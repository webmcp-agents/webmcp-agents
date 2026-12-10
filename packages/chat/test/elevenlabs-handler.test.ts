import { afterEach, describe, expect, it, vi } from "vitest";
import { createElevenLabsHandler } from "../src/server/elevenlabs-handler";
import { REALTIME_LIMITS } from "../src/server/realtime-handler";

const KEY = "sk_elevenlabs_live_0123456789abcdefghij";
const AGENT = "agent_01testagent";

/** A `fetch` standing in for ElevenLabs: records every request and answers `answer`. */
function stubFetch(
  answer: (url: string, init?: RequestInit) => Response = () => Response.json({ token: "conv_token_short", conversation_id: "conv_1" }),
) {
  const requests: { url: string; init?: RequestInit }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, ...(init && { init }) });
    return answer(url, init);
  }) as unknown as typeof globalThis.fetch;
  return { fetch, requests };
}

const post = (body: unknown = {}, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/elevenlabs", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const get = () => new Request("http://localhost/api/elevenlabs", { method: "GET" });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createElevenLabsHandler (R-VOICE-10)", () => {
  it("answers a conversation token from ElevenLabs, and nothing of the key", async () => {
    const { fetch, requests } = stubFetch();
    const handler = createElevenLabsHandler({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch });
    const res = await handler(post());
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      token: "conv_token_short",
      agentId: AGENT,
      limits: { maxDurationMs: REALTIME_LIMITS.maxDurationMs, idleMs: REALTIME_LIMITS.idleMs },
    });
    // the key went to ElevenLabs in its header, never back to the browser
    expect(text).not.toContain(KEY);
    expect([...res.headers.values()].join(" ")).not.toContain(KEY);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe(`https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${AGENT}`);
    expect(new Headers(requests[0]!.init?.headers).get("xi-api-key")).toBe(KEY);
  });

  it("refuses an agent id it was not given, and asks ElevenLabs nothing", async () => {
    const { fetch, requests } = stubFetch();
    const handler = createElevenLabsHandler({ agentId: [AGENT, "agent_02other"], env: { ELEVENLABS_API_KEY: KEY }, fetch });
    expect((await handler(post({ agentId: "agent_99stranger" }))).status).toBe(400);
    expect((await handler(post({ agentId: "agent_02other" }))).status).toBe(200);
    expect(requests.map((r) => new URL(r.url).searchParams.get("agent_id"))).toEqual(["agent_02other"]);
  });

  it("names a missing key in the server log on GET and POST, never in a response", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fetch, requests } = stubFetch();
    const handler = createElevenLabsHandler({ agentId: AGENT, env: {}, fetch });
    const info = await handler(get());
    const infoText = await info.text();
    expect(JSON.parse(infoText)).toMatchObject({ enabled: false, agents: [AGENT], allowlist: null });
    expect(infoText).not.toContain("ELEVENLABS_API_KEY");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ELEVENLABS_API_KEY"));
    const res = await handler(post());
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ error: "voice_not_configured" });
    expect(body).not.toContain("ELEVENLABS");
    expect(requests).toHaveLength(0);
  });

  it("runs the origin check and the guard before any work, and the budget only after validation", async () => {
    const { fetch, requests } = stubFetch();
    const order: string[] = [];
    const handler = createElevenLabsHandler({
      agentId: AGENT,
      env: { ELEVENLABS_API_KEY: KEY },
      fetch,
      guard: () => {
        order.push("guard");
        return undefined;
      },
      beforeProvider: (_req, context) => {
        order.push(`budget:${context.agentId}`);
        return undefined;
      },
    });
    expect((await handler(post({}, { origin: "https://evil.example" }))).status).toBe(403);
    expect(order).toEqual([]);
    expect((await handler(post({ agentId: "agent_99stranger" }))).status).toBe(400);
    expect(order).toEqual(["guard"]);
    const malformed = new Request("http://localhost/api/elevenlabs", { method: "POST", body: "{not json" });
    expect((await handler(malformed)).status).toBe(400);
    expect(order).toEqual(["guard", "guard"]);
    expect((await handler(post())).status).toBe(200);
    expect(order).toEqual(["guard", "guard", "guard", `budget:${AGENT}`]);
    expect(requests).toHaveLength(1);
  });

  it("lets the guard and the budget refuse", async () => {
    const { fetch, requests } = stubFetch();
    const guarded = createElevenLabsHandler({
      agentId: AGENT,
      env: { ELEVENLABS_API_KEY: KEY },
      fetch,
      guard: () => Response.json({ error: "rate_limited" }, { status: 429 }),
    });
    expect((await guarded(post())).status).toBe(429);
    const budgeted = createElevenLabsHandler({
      agentId: AGENT,
      env: { ELEVENLABS_API_KEY: KEY },
      fetch,
      beforeProvider: () => Response.json({ error: "budget" }, { status: 429 }),
    });
    expect((await budgeted(post())).status).toBe(429);
    expect(requests).toHaveLength(0);
  });

  it("masks the key in ElevenLabs' refusal before the log, and answers voice_failed only", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetch } = stubFetch(() => new Response(`{"detail":"invalid api key ${KEY}"}`, { status: 401 }));
    const handler = createElevenLabsHandler({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch });
    const res = await handler(post());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "voice_failed" });
    const lines = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(lines).toContain("status 401");
    expect(lines).toContain("[REDACTED]");
    expect(lines).not.toContain(KEY);
  });

  it("masks the key it sent when the variable has a trailing newline", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetch, requests } = stubFetch(() => new Response(`{"detail":"invalid api key ${KEY}"}`, { status: 401 }));
    const handler = createElevenLabsHandler({ agentId: AGENT, env: { ELEVENLABS_API_KEY: `${KEY}\n` }, fetch });
    expect((await handler(post())).status).toBe(502);
    expect(new Headers(requests[0]!.init?.headers).get("xi-api-key")).toBe(KEY);
    const lines = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(lines).toContain("[REDACTED]");
    expect(lines).not.toContain(KEY);
  });

  it("logs every failed token request, but remembers only once-lines", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fetch } = stubFetch(() => new Response("upstream down", { status: 500 }));
    const handler = createElevenLabsHandler({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch });
    for (let i = 0; i < 3; i++) expect((await handler(post())).status).toBe(502);
    // the same failure three times is three lines: nothing per request is kept, so nothing grows
    expect(error).toHaveBeenCalledTimes(3);
    const off = createElevenLabsHandler({ agentId: AGENT, env: {} });
    for (let i = 0; i < 3; i++) await off(post());
    // the missing key is a once-line
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("reports the allowlist and the capped bounds on GET", async () => {
    const handler = createElevenLabsHandler({
      agentId: AGENT,
      env: { ELEVENLABS_API_KEY: KEY },
      tools: ["add_to_cart", "view_cart"],
      maxDurationMs: 120_000,
      idleMs: 30_000,
    });
    const info = await (await handler(get())).json();
    expect(info).toEqual({
      enabled: true,
      agents: [AGENT],
      limits: { maxDurationMs: 120_000, idleMs: 30_000 },
      allowlist: [{ name: "add_to_cart" }, { name: "view_cart" }],
    });
  });

  it("answers 499 and drops the token for a request that is gone", async () => {
    const controller = new AbortController();
    const { fetch } = stubFetch(() => {
      controller.abort();
      return Response.json({ token: "conv_token_short" });
    });
    const handler = createElevenLabsHandler({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch });
    const req = new Request("http://localhost/api/elevenlabs", { method: "POST", body: "{}", signal: controller.signal });
    const res = await handler(req);
    expect(res.status).toBe(499);
    expect(await res.text()).not.toContain("conv_token_short");
  });

  it("throws at creation without an agent id", () => {
    expect(() => createElevenLabsHandler({ agentId: "" })).toThrow(/agentId/);
    expect(() => createElevenLabsHandler({ agentId: AGENT, idleMs: 0 })).toThrow(RangeError);
  });
});
