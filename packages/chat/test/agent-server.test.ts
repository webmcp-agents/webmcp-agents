import type { Experimental_RealtimeFactory } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "../src/agent";
import { type AgentServerOptions, createWebMCPAgentServer } from "../src/server/agent-server";
import { mockSpeechModel, mockTranscriptionModel, speechRequest, transcriptionRequest } from "@webmcp-agents/testing/chat";
import { chatRequest, mockModel, readChatStream } from "@webmcp-agents/testing/server";

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["add_to_cart"] });

/** A realtime source that mints without the network. */
function realtimeSource() {
  const calls: unknown[] = [];
  const realtime = Object.assign(() => {}, {
    getToken: async (options: unknown) => {
      calls.push(options);
      return { token: "ek_short_lived", url: "wss://realtime.example.test/v1", expiresAt: 1_900_000_000 };
    },
  }) as unknown as Experimental_RealtimeFactory;
  return { source: { realtime, model: "gpt-realtime", provider: "openai" }, calls };
}

/** A server with every feature that phase 1 serves, sessions off (they have their own tests). */
function fullServer(extra: Partial<AgentServerOptions> = {}) {
  const model = mockModel([{ text: "Hello." }]);
  const transcriptionModel = mockTranscriptionModel(["Add two mugs."]);
  const speechModel = mockSpeechModel();
  const realtime = realtimeSource();
  const server = createWebMCPAgentServer({
    agents: [shopper],
    models: { fast: model },
    voice: { transcription: { model: transcriptionModel }, speech: { model: speechModel }, realtime: { model: realtime.source } },
    session: false,
    env: {},
    ...extra,
  });
  return { server, model, transcriptionModel, speechModel, realtime };
}

const realtimeRequest = (url: string) =>
  new Request(`${url}?agent=shopper`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionConfig: { tools: [] } }),
  });

afterEach(() => vi.restoreAllMocks());

describe("createWebMCPAgentServer: routes", () => {
  it("returns fetch, GET, POST and OPTIONS bound to one router", async () => {
    const { server } = fullServer();
    for (const method of [server.fetch, server.GET, server.POST]) {
      expect((await method(new Request("http://localhost/api/agents"))).status).toBe(200);
    }
    expect((await server.OPTIONS(new Request("http://localhost/api/agents/chat", { method: "OPTIONS" }))).status).toBe(204);
  });

  it.each(["/api/agents", "/agents", "/assistant/v2"])("serves every route mounted at %s", async (base) => {
    const { server, model, transcriptionModel, speechModel, realtime } = fullServer();
    const url = `http://localhost${base}`;
    const manifest = await server.fetch(new Request(url));
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get("cache-control")).toBe("no-store");
    expect((await manifest.json()).version).toBe(1);

    const chat = await readChatStream(await server.fetch(chatRequest({ messages: ["hi"], agent: "shopper" }, { url: `${url}/chat` })));
    expect(chat.some((p) => p.type === "text-delta")).toBe(true);
    expect(model.calls).toHaveLength(1);

    const said = await server.fetch(transcriptionRequest({ url: `${url}/transcribe` }));
    expect(await said.json()).toMatchObject({ text: "Add two mugs." });
    expect(transcriptionModel.calls).toHaveLength(1);

    const spoken = await server.fetch(speechRequest({ url: `${url}/speech` }));
    expect(spoken.status).toBe(200);
    expect(speechModel.calls).toHaveLength(1);

    const minted = await server.fetch(realtimeRequest(`${url}/realtime`));
    expect(minted.status).toBe(200);
    expect(realtime.calls).toHaveLength(1);
  });

  it("serves the manifest on an optional catch-all's bare path and with a trailing slash", async () => {
    const { server } = fullServer();
    expect((await server.fetch(new Request("http://localhost/api/agents/"))).status).toBe(200);
  });

  it("answers 404 for an unknown sub-path and 405 for a method a route does not take", async () => {
    const { server, model } = fullServer();
    const unknown = await server.fetch(new Request("http://localhost/api/agents/other", { method: "POST", body: "{}" }));
    expect(unknown.status).toBe(404);
    const getChat = await server.fetch(new Request("http://localhost/api/agents/chat"));
    expect(getChat.status).toBe(405);
    expect(getChat.headers.get("allow")).toBe("POST, OPTIONS");
    const put = await server.fetch(new Request("http://localhost/api/agents", { method: "PUT" }));
    expect(put.status).toBe(405);
    expect(model.calls).toHaveLength(0);
  });

  it("answers 404 for a feature left out, and the manifest says it is off", async () => {
    const transcribe = mockTranscriptionModel();
    const server = createWebMCPAgentServer({ agents: [shopper], models: { fast: mockModel([]) }, session: false, env: {} });
    const res = await server.fetch(transcriptionRequest({ url: "http://localhost/api/agents/transcribe" }));
    expect(res.status).toBe(404);
    expect(transcribe.calls).toHaveLength(0);
    const manifest = await (await server.fetch(new Request("http://localhost/api/agents"))).json();
    expect(manifest).toMatchObject({ transcription: { enabled: false }, speech: { enabled: false }, realtime: { enabled: false } });
    expect((await server.fetch(new Request("http://localhost/api/agents/telemetry", { method: "POST" }))).status).toBe(404);
  });

  it("with speech only, serves /speech and answers 404 on /transcribe and /realtime", async () => {
    const server = createWebMCPAgentServer({ voice: { speech: { model: mockSpeechModel() } }, session: false, env: {} });
    expect((await server.fetch(speechRequest({ url: "http://localhost/api/agents/speech" }))).status).toBe(200);
    expect((await server.fetch(transcriptionRequest({ url: "http://localhost/api/agents/transcribe" }))).status).toBe(404);
    expect((await server.fetch(realtimeRequest("http://localhost/api/agents/realtime"))).status).toBe(404);
    // no agents and no models: chat is off too
    expect((await server.fetch(chatRequest({ messages: ["hi"] }, { url: "http://localhost/api/agents/chat" }))).status).toBe(404);
  });
});

describe("createWebMCPAgentServer: shared options", () => {
  it("one guard answers for every route", async () => {
    const { server, model, transcriptionModel, speechModel, realtime } = fullServer({
      guard: () => new Response("blocked", { status: 403 }),
    });
    const url = "http://localhost/api/agents";
    expect((await server.fetch(new Request(url))).status).toBe(403);
    expect((await server.fetch(chatRequest({ messages: ["hi"] }, { url: `${url}/chat` }))).status).toBe(403);
    expect((await server.fetch(transcriptionRequest({ url: `${url}/transcribe` }))).status).toBe(403);
    expect((await server.fetch(speechRequest({ url: `${url}/speech` }))).status).toBe(403);
    expect((await server.fetch(realtimeRequest(`${url}/realtime`))).status).toBe(403);
    expect([model.calls, transcriptionModel.calls, speechModel.calls, realtime.calls].every((c) => c.length === 0)).toBe(true);
  });

  it("refuses a browser's cross-site request with 403", async () => {
    const { server } = fullServer();
    const res = await server.fetch(
      chatRequest({ messages: ["hi"] }, { url: "http://localhost/api/agents/chat", origin: "https://evil.example" }),
    );
    expect(res.status).toBe(403);
  });

  it("calls `before` with each feature, before the provider, and sends what it returns", async () => {
    const seen: string[] = [];
    const before = vi.fn((_req: Request, { feature }: { feature: string }) => {
      seen.push(feature);
      return feature === "speech" ? new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 }) : undefined;
    });
    const { server, model, transcriptionModel, speechModel, realtime } = fullServer({ before });
    const url = "http://localhost/api/agents";
    await readChatStream(await server.fetch(chatRequest({ messages: ["hi"], agent: "shopper" }, { url: `${url}/chat` })));
    expect((await server.fetch(transcriptionRequest({ url: `${url}/transcribe` }))).status).toBe(200);
    const refused = await server.fetch(speechRequest({ url: `${url}/speech` }));
    expect(refused.status).toBe(429);
    expect((await server.fetch(realtimeRequest(`${url}/realtime`))).status).toBe(200);
    expect(seen).toEqual(["chat", "transcribe", "speech", "realtime"]);
    // the speech provider was never called; the others were
    expect(speechModel.calls).toHaveLength(0);
    expect([model.calls.length, transcriptionModel.calls.length, realtime.calls.length]).toEqual([1, 1, 1]);
  });

  it("does not call `before` for a request that fails validation", async () => {
    const before = vi.fn(() => undefined);
    const { server } = fullServer({ before });
    const res = await server.fetch(
      new Request("http://localhost/api/agents/chat", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }),
    );
    expect(res.status).toBe(400);
    expect(before).not.toHaveBeenCalled();
  });

  it("passes the session id to `before`", async () => {
    const before = vi.fn((_req: Request, _context: { feature: string; session?: string }) => undefined);
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models: { fast: mockModel([{ text: "hi" }]) },
      before,
      env: { WEB_AGENTS_SESSION_SECRET: "s".repeat(32) },
    });
    const first = await server.fetch(new Request("http://localhost/api/agents"));
    const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
    await readChatStream(
      await server.fetch(
        chatRequest({ messages: ["hi"], agent: "shopper" }, { url: "http://localhost/api/agents/chat", headers: { cookie } }),
      ),
    );
    expect(before.mock.calls[0]![1]).toEqual({ feature: "chat", session: expect.stringMatching(/^[\w-]{22}$/) });
  });
});
