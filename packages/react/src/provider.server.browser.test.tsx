/**
 * The provider's agent server (task 2.1, D17, R-MAN-2, R-CUSTOM-5, R-ACC-3): one manifest `GET` per mount, again after
 * a `401 session_required`, the challenge before the `GET` once the tab has seen the server ask for one, and
 * `useWebAgents()` with `manifest`, `enabledTools` and `{ optional }`. The server is a stand-in answering `fetch`.
 */
import { defineWebTool } from "@webmcp-agents/core";
import { type AgentServerManifest, CHALLENGE_HEADER, DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { modelContext, sleep } from "@webmcp-agents/testing";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { useOptionalWebAgents, useWebAgents, type WebAgentsValue } from "./context";
import { WebAgentsProvider, type WebAgentsProviderProps } from "./provider";
import { EnableTools, useEnableTools } from "./use-enable-tools";
import { useEnabledTools } from "./use-enabled-tools";
import { useAnswerGrace, useToolAnswer } from "./use-tool-answer";

const manifest = (challenge?: Record<string, unknown>): AgentServerManifest => ({
  version: 1,
  agents: ["shopper"],
  chat: { enabled: true, models: ["fast", "smart"], default: "fast" },
  transcription: { enabled: true, maxDurationMs: 60000 },
  speech: { enabled: false },
  realtime: { enabled: false },
  telemetry: { enabled: false },
  session: { required: true, ...(challenge && { challenge }) },
});

/** A stand-in agent server under `base`: the manifest, and a chat route that wants a session started by a GET. */
function serve({ base = "/api/agents", challenge }: { base?: string; challenge?: Record<string, unknown> } = {}) {
  const seen: { method: string; path: string; token: string | null }[] = [];
  let sessions = 0;
  let expired = false;
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init = {}) => {
    const url = new URL(String(input), location.origin);
    if (!url.pathname.startsWith(base)) return real(input, init);
    const method = init.method ?? "GET";
    const token = new Headers(init.headers).get(CHALLENGE_HEADER);
    seen.push({ method, path: url.pathname, token });
    if (method === "GET" && url.pathname === base) {
      if (!challenge || token === "ok") sessions++;
      return Response.json(manifest(challenge));
    }
    if (method === "POST" && url.pathname === `${base}/chat`) {
      if (!sessions || expired) {
        expired = false;
        return Response.json({ error: "session_required" }, { status: 401 });
      }
      return Response.json({ ok: true });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  });
  return {
    seen,
    gets: () => seen.filter((r) => r.method === "GET"),
    expire: () => {
      expired = true;
    },
  };
}

let latest: WebAgentsValue | null = null;
function Probe({ optional }: { optional?: boolean }) {
  latest = useWebAgents({ optional });
  return null;
}

function App(props: Partial<WebAgentsProviderProps>) {
  return (
    <StrictMode>
      <WebAgentsProvider visuals={false} devtools={false} {...props}>
        <Probe />
        <Probe />
      </WebAgentsProvider>
    </StrictMode>
  );
}

describe("<WebAgentsProvider> and its agent server", () => {
  beforeAll(() => modelContext());
  afterEach(async () => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    latest = null;
    await sleep(20); // deferred releases of the unmounted tree
  });

  it("reads the manifest once per mount, under StrictMode, for every component", async () => {
    const server = serve();
    const screen = await render(<App />);
    await vi.waitFor(() => expect(latest?.manifest?.chat.models).toEqual(["fast", "smart"]));
    expect(latest?.manifest?.transcription.enabled).toBe(true);
    expect(server.gets()).toEqual([{ method: "GET", path: "/api/agents", token: null }]);
    await screen.unmount();
  });

  it("derives every route from `endpoint`", async () => {
    const server = serve({ base: "/agents" });
    const screen = await render(<App endpoint="/agents" />);
    await vi.waitFor(() => expect(latest?.manifest).toBeDefined());
    expect(latest?.server?.url("chat")).toBe("/agents/chat");
    expect(latest?.server?.url("telemetry")).toBe("/agents/telemetry");
    expect((await latest!.server!.fetch("chat", { method: "POST", body: "{}" })).status).toBe(200);
    expect(server.seen.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /agents", "POST /agents/chat"]);
    await screen.unmount();
  });

  it("reads it again when a request answers 401 session_required, then retries once", async () => {
    const server = serve();
    const screen = await render(<App />);
    await vi.waitFor(() => expect(latest?.manifest).toBeDefined());
    server.expire();
    const res = await latest!.server!.fetch("chat", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(server.seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      "GET /api/agents",
      "POST /api/agents/chat",
      "GET /api/agents",
      "POST /api/agents/chat",
    ]);
    await screen.unmount();
  });

  it("answers a challenge after the first GET, then before the GET on the next load", async () => {
    const server = serve({ challenge: { siteKey: "site-1" } });
    const challenge = vi.fn(async ({ siteKey }: Readonly<Record<string, unknown>>) => (siteKey === "site-1" ? "ok" : ""));
    const first = await render(<App challenge={challenge} />);
    await vi.waitFor(() => expect(server.gets()).toHaveLength(2));
    expect(server.gets().map((r) => r.token)).toEqual([null, "ok"]);
    expect(challenge).toHaveBeenCalledWith({ siteKey: "site-1" });
    await first.unmount();

    // the tab has seen the server ask: the token goes with the one GET
    server.seen.length = 0;
    const second = await render(<App challenge={challenge} />);
    await vi.waitFor(() => expect(latest?.manifest).toBeDefined());
    await sleep(20);
    expect(server.gets()).toEqual([{ method: "GET", path: "/api/agents", token: "ok" }]);
    await second.unmount();
  });

  it("names the missing `challenge` prop when the server asks for one", async () => {
    serve({ challenge: { siteKey: "site-1" } });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const screen = await render(<App />);
    await vi.waitFor(() => expect(latest?.server?.state()).toMatchObject({ status: "ready", session: "challenge-missing" }));
    expect(error.mock.calls.flat().join(" ")).toContain("pass <WebAgentsProvider challenge={…}>");
    await screen.unmount();
  });

  it("makes no request with endpoint={false}", async () => {
    const server = serve();
    const screen = await render(<App endpoint={false} />);
    await sleep(50);
    expect(latest?.server).toBeNull();
    expect(latest?.manifest).toBeUndefined();
    expect(server.seen).toEqual([]);
    await screen.unmount();
  });
});

describe("useWebAgents()", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    latest = null;
    await sleep(20);
  });

  it("returns null outside a provider with { optional: true }", async () => {
    latest = {} as WebAgentsValue;
    const screen = await render(<Probe optional />);
    expect(latest).toBeNull();
    await screen.unmount();
  });

  it("lists the enabled tools", async () => {
    serve();
    const listed = defineWebTool({ id: "provider_server_listed", description: "A tool.", execute: async () => "ok" });
    const screen = await render(
      <WebAgentsProvider visuals={false} devtools={false} tools={{ listed }}>
        <Probe />
      </WebAgentsProvider>,
    );
    await vi.waitFor(() => expect(latest?.enabledTools).toContain("provider_server_listed"));
    await screen.unmount();
  });
});

let optional: unknown = "unset";
let ids: readonly string[] = [];
/** A component on the replaced hooks. */
function Old() {
  optional = useOptionalWebAgents();
  ids = useEnabledTools();
  return null;
}

/** A component on the replaced tool hooks (R-CUSTOM-6). */
const answers: boolean[] = [];
function Replaced() {
  useEnableTools([]);
  answers.push(typeof useToolAnswer().answer === "function", typeof useAnswerGrace().answer === "function");
  return <EnableTools names={[]} />;
}

describe("the replaced hooks", () => {
  afterEach(async () => {
    delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
    resetDeprecations();
    vi.restoreAllMocks();
    await sleep(20);
  });

  it("useOptionalWebAgents and useEnabledTools still work and warn once each, naming the replacement", async () => {
    serve();
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const screen = await render(
      <WebAgentsProvider visuals={false} devtools={false}>
        <Old />
        <Old />
      </WebAgentsProvider>,
    );
    expect(optional).not.toBeNull();
    expect(ids).toEqual([]);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines).toEqual([
      "[webmcp-agents] useOptionalWebAgents is deprecated: use useWebAgents({ optional: true }). See /docs/more/migration#use-optional-web-agents",
      "[webmcp-agents] useEnabledTools is deprecated: use useWebAgents().enabledTools. See /docs/more/migration#use-enabled-tools",
    ]);
    await screen.unmount();
  });

  it("useEnableTools, <EnableTools> and useAnswerGrace still work and warn once each; useToolAnswer does not warn (R-CUSTOM-6, D21)", async () => {
    serve();
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    answers.length = 0;
    const screen = await render(
      <WebAgentsProvider visuals={false} devtools={false}>
        <Replaced />
        <Replaced />
      </WebAgentsProvider>,
    );
    expect(answers.every(Boolean)).toBe(true);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines).toHaveLength(3);
    expect(lines).toEqual([
      expect.stringMatching(/^\[webmcp-agents\] useEnableTools is deprecated: call useWebTool\(tool, \{ enabled \}\).*#use-enable-tools$/),
      expect.stringMatching(/^\[webmcp-agents\] useAnswerGrace is deprecated: useToolAnswer.*#use-tool-answer$/),
      expect.stringMatching(/^\[webmcp-agents\] <EnableTools> is deprecated: .*#use-enable-tools$/),
    ]);
    await screen.unmount();
  });

  it("say nothing outside development", async () => {
    serve();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const screen = await render(
      <WebAgentsProvider visuals={false} devtools={false}>
        <Old />
      </WebAgentsProvider>,
    );
    expect(warn).not.toHaveBeenCalled();
    await screen.unmount();
  });
});
