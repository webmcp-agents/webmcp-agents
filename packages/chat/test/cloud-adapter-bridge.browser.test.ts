/**
 * The phase 1 bridge in the browser (task 1.16, D18): today's `createCloudAdapter` in Chromium against the agent
 * server, whose chat route takes no GET, so the adapter reads its status from the manifest at the parent path and runs
 * a step; and against `createChatHandler`, which it talks to exactly as before. Sessions are off here: Chromium drops
 * `Cookie` and `Set-Cookie` from a Request or Response built in script, so the session and challenge paths run in
 * cloud-adapter-bridge.test.ts (Node), and turnstile.browser.test.ts checks the challenge header.
 */
import { mockModel, text } from "@webmcp-agents/testing/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCloudAdapter } from "../src/adapter/cloud";
import { defineWebAgent } from "../src/agent";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { createChatHandler } from "../src/server/handler";
import type { AgentMessage, AgentStreamPart } from "../src/types";

const user: AgentMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] };
const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["add_to_cart"] });

/** The page's requests to an in-page server: every one seen, as method and path. */
function pageOf(serve: (req: Request) => Promise<Response>) {
  const seen: string[] = [];
  const fetch = vi.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const req = new Request(new URL(String(url), location.origin), init);
    seen.push(`${req.method} ${new URL(req.url).pathname}`);
    return serve(req);
  }) as unknown as typeof globalThis.fetch;
  return { fetch, seen };
}

async function said(adapter: ReturnType<typeof createCloudAdapter>, agent?: typeof shopper): Promise<string> {
  const parts: AgentStreamPart[] = [];
  for await (const p of adapter.run({
    messages: [user],
    tools: [],
    signal: new AbortController().signal,
    callTool: vi.fn(),
    ...(agent && { agent }),
  }))
    parts.push(p);
  return parts
    .filter((p) => p.type === "text-delta")
    .map((p) => (p as { delta: string }).delta)
    .join("");
}

afterEach(() => vi.restoreAllMocks());

describe("createCloudAdapter in the browser (D18)", () => {
  it("against createWebMCPAgentServer: ready from the parent path's manifest after the chat route's 405, then a step", async () => {
    const server = createWebMCPAgentServer({ agents: [shopper], models: { fast: mockModel([text("Hello.")]) }, session: false, env: {} });
    const page = pageOf((req) => server.fetch(req));
    const adapter = createCloudAdapter({ api: "/api/agents/chat", fetch: page.fetch });
    expect(adapter.status!().state).toBe("loading");
    await vi.waitFor(() => expect(adapter.status!().state).toBe("ready"));
    expect(await said(adapter, shopper)).toBe("Hello.");
    expect(page.seen).toEqual(["GET /api/agents/chat", "GET /api/agents", "POST /api/agents/chat"]);
  });

  it("against a server whose chat is off: the manifest says so and the adapter is unavailable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = createWebMCPAgentServer({ models: { fast: { provider: "openai", model: "gpt-5.5" } }, session: false, env: {} });
    const adapter = createCloudAdapter({ api: "/api/agents/chat", fetch: pageOf((req) => server.fetch(req)).fetch });
    adapter.status!();
    await vi.waitFor(() => expect(adapter.status!()).toMatchObject({ state: "unavailable", code: "chat_disabled" }));
  });

  it("against createChatHandler: unchanged, every request on its own endpoint", async () => {
    const handler = createChatHandler({ model: mockModel([text("Hello.")]) });
    const page = pageOf(handler);
    const adapter = createCloudAdapter({ fetch: page.fetch });
    adapter.status!();
    await vi.waitFor(() => expect(adapter.status!().state).toBe("ready"));
    expect(await said(adapter)).toBe("Hello.");
    expect(page.seen).toEqual(["GET /api/chat", "POST /api/chat"]);
  });
});
