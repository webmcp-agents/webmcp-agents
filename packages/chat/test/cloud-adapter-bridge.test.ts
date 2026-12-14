/**
 * The phase 1 bridge with sessions (task 1.16, D18, D25): today's `createCloudAdapter` against the agent server, whose
 * chat route takes no GET, so the adapter starts its session and reads its status from the manifest at the parent path;
 * with a challenge answered by `turnstileHeaders`' headers (its token under the library's header too); and against
 * `createChatHandler`, which it talks to exactly as before. In Node: Chromium drops `Cookie` and `Set-Cookie` from a
 * Request or Response built in script, so a session cannot cross an in-page server (the browser file runs the rest).
 */
import { mockModel, text } from "@webmcp-agents/testing/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCloudAdapter } from "../src/adapter/cloud";
import { defineWebAgent } from "../src/agent";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { createChatHandler } from "../src/server/handler";
import type { AgentMessage, AgentStreamPart } from "../src/types";

const SECRET = "a-session-secret-of-32-characters!";
const user: AgentMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] };
const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["add_to_cart"] });

/** A browser's view of a server: every request seen, and a one-cookie jar (a Response made in JS sets none). */
function browserOf(serve: (req: Request) => Promise<Response>) {
  let jar: string | undefined;
  const seen: { method: string; path: string; challenge: string | null }[] = [];
  const fetch = vi.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const req = new Request(new URL(String(url), "http://localhost"), init);
    const headers = new Headers(req.headers);
    if (jar) headers.set("cookie", jar);
    seen.push({ method: req.method, path: new URL(req.url).pathname, challenge: headers.get("x-web-agents-challenge") });
    const res = await serve(new Request(req, { headers }));
    const set = res.headers.get("set-cookie");
    if (set) jar = set.split(";")[0];
    return res;
  }) as unknown as typeof globalThis.fetch;
  return { fetch, seen };
}

async function run(adapter: ReturnType<typeof createCloudAdapter>, agent: typeof shopper | null = shopper): Promise<AgentStreamPart[]> {
  const parts: AgentStreamPart[] = [];
  for await (const p of adapter.run({
    messages: [user],
    tools: [],
    signal: new AbortController().signal,
    callTool: vi.fn(),
    ...(agent && { agent }),
  }))
    parts.push(p);
  return parts;
}

const said = (parts: AgentStreamPart[]) =>
  parts
    .filter((p) => p.type === "text-delta")
    .map((p) => (p as { delta: string }).delta)
    .join("");

/** What `turnstileHeaders` resolves to once Cloudflare answered `token` (turnstile.browser.test.ts checks it does). */
const solved = (token: string) => async () => ({ "x-turnstile-token": token, "x-web-agents-challenge": token });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createCloudAdapter against createWebMCPAgentServer (D18)", () => {
  it("reads its status from the parent path's manifest once the chat route answers GET with 405", async () => {
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models: { fast: mockModel([text("Hello.")]) },
      session: { secret: SECRET },
      env: {},
    });
    const browser = browserOf((req) => server.fetch(req));
    // the status check runs in a browser only
    vi.stubGlobal("window", globalThis);
    const adapter = createCloudAdapter({ api: "/api/agents/chat", fetch: browser.fetch });
    expect(adapter.status!().state).toBe("loading");
    await vi.waitFor(() => expect(adapter.status!().state).toBe("ready"));
    expect(browser.seen.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /api/agents/chat", "GET /api/agents"]);

    // the manifest's GET started the session: the step goes straight through
    expect(said(await run(adapter))).toBe("Hello.");
    expect(browser.seen.slice(2).map((r) => `${r.method} ${r.path}`)).toEqual(["POST /api/agents/chat"]);
  });

  it("starts the session on a 401 from the manifest, then retries the step", async () => {
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models: { fast: mockModel([text("Hello.")]) },
      session: { secret: SECRET },
      env: {},
    });
    const browser = browserOf((req) => server.fetch(req));
    const adapter = createCloudAdapter({ api: "/api/agents/chat", fetch: browser.fetch });
    expect(said(await run(adapter))).toBe("Hello.");
    expect(browser.seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      "POST /api/agents/chat",
      "GET /api/agents/chat",
      "GET /api/agents",
      "POST /api/agents/chat",
    ]);
  });

  it("answers the server's challenge with turnstileHeaders' headers: verify gets the token from the library's header (D25)", async () => {
    const verify = vi.fn((token: string) => token === "solved");
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models: { fast: mockModel([text("Hello.")]) },
      session: { secret: SECRET, challenge: { public: { siteKey: "site-1" }, verify } },
      env: {},
    });
    const browser = browserOf((req) => server.fetch(req));
    const adapter = createCloudAdapter({
      api: "/api/agents/chat",
      fetch: browser.fetch,
      sessionHeaders: solved("solved"),
    });
    expect(said(await run(adapter))).toBe("Hello.");
    expect(verify).toHaveBeenCalledWith("solved", expect.any(Request));
    expect(browser.seen.find((r) => r.path === "/api/agents")?.challenge).toBe("solved");
  });

  it("a challenge the server's verify refuses reads as a session error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models: { fast: mockModel([text("never")]) },
      session: { secret: SECRET, challenge: { public: { siteKey: "site-1" }, verify: () => false } },
      env: {},
    });
    const adapter = createCloudAdapter({
      api: "/api/agents/chat",
      fetch: browserOf((req) => server.fetch(req)).fetch,
      sessionHeaders: solved("forged"),
    });
    expect((await run(adapter)).at(-1)).toMatchObject({ type: "error", code: "session" });
  });
});

describe("createCloudAdapter against createChatHandler (unchanged)", () => {
  it("checks and starts the session on its own endpoint, never the parent path", async () => {
    const handler = createChatHandler({ model: mockModel([text("Hello.")]), session: { secret: SECRET } });
    const browser = browserOf(handler);
    vi.stubGlobal("window", globalThis);
    const adapter = createCloudAdapter({ fetch: browser.fetch });
    adapter.status!();
    await vi.waitFor(() => expect(adapter.status!().state).toBe("ready"));
    expect(said(await run(adapter, null))).toBe("Hello.");
    expect(browser.seen.map((r) => r.path).every((path) => path === "/api/chat")).toBe(true);
  });
});
