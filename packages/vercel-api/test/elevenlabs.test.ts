import { describe, expect, it, vi } from "vitest";
import { createVercelElevenLabsRoute } from "../src/index";

const KEY = "sk_elevenlabs_live_0123456789abcdefghij";
const AGENT = "agent_01testagent";
const URL_ = "https://demo.example/api/elevenlabs";

/** ElevenLabs' token endpoint without the network, counting its calls. */
function elevenlabs() {
  const calls: string[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return Response.json({ token: "conv_token_short", conversation_id: "conv_1" });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

const token = (headers: Record<string, string> = {}, agentId?: string) =>
  new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://demo.example", "x-forwarded-for": "1.2.3.4", ...headers },
    body: JSON.stringify(agentId ? { agentId } : {}),
  });

describe("createVercelElevenLabsRoute", () => {
  it("answers a same-origin token and never the key", async () => {
    const { fetch, calls } = elevenlabs();
    const route = createVercelElevenLabsRoute({ app: "el", env: { ELEVENLABS_API_KEY: KEY, ELEVENLABS_AGENT_ID: AGENT }, fetch });
    const res = await route.POST(token());
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(JSON.parse(body)).toMatchObject({ token: "conv_token_short", agentId: AGENT });
    expect(body).not.toContain(KEY);
    expect(calls).toEqual([`https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${AGENT}`]);
  });

  it("refuses another origin before asking ElevenLabs", async () => {
    const { fetch, calls } = elevenlabs();
    const route = createVercelElevenLabsRoute({ app: "el-origin", env: { ELEVENLABS_API_KEY: KEY }, agentId: AGENT, fetch });
    expect((await route.POST(token({ origin: "https://evil.example" }))).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("spends the daily budget only on tokens it asks for (ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY)", async () => {
    const { fetch, calls } = elevenlabs();
    const route = createVercelElevenLabsRoute({
      app: "el-budget",
      env: { ELEVENLABS_API_KEY: KEY, ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY: "1" },
      agentId: AGENT,
      fetch,
    });
    // refused by the handler anyway (an agent it does not serve): nothing spent
    for (let i = 0; i < 3; i++)
      expect((await route.POST(token({ "x-forwarded-for": `10.0.0.${i}` }, "agent_99stranger"))).status).toBe(400);
    expect((await route.POST(token())).status).toBe(200);
    expect((await route.POST(token({ "x-forwarded-for": "9.9.9.9" }))).status).toBe(503);
    expect(calls).toHaveLength(1);
  });

  it("limits requests per IP per minute (ELEVENLABS_RATE_LIMIT_PER_MINUTE)", async () => {
    const { fetch } = elevenlabs();
    const route = createVercelElevenLabsRoute({
      app: "el-rate",
      env: { ELEVENLABS_API_KEY: KEY, ELEVENLABS_RATE_LIMIT_PER_MINUTE: "2" },
      agentId: AGENT,
      fetch,
    });
    expect((await route.POST(token())).status).toBe(200);
    expect((await route.POST(token())).status).toBe(200);
    expect((await route.POST(token())).status).toBe(429);
  });

  it("caps the session length and idle time from the env, and needs an agent id", async () => {
    const route = createVercelElevenLabsRoute({
      app: "el-limits",
      env: { ELEVENLABS_API_KEY: KEY, WEB_AGENTS_ELEVENLABS_MAX_MINUTES: "2", WEB_AGENTS_ELEVENLABS_IDLE_SECONDS: "15" },
      agentId: AGENT,
    });
    const info = await (await route.GET(new Request(URL_, { headers: { origin: "https://demo.example" } }))).json();
    expect(info.limits).toEqual({ maxDurationMs: 120_000, idleMs: 15_000 });
    expect(() => createVercelElevenLabsRoute({ app: "el-none", env: {} })).toThrow(/ELEVENLABS_AGENT_ID/);
  });
});
