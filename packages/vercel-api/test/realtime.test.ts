import type { Experimental_RealtimeFactory } from "ai";
import { defineWebAgent } from "@webmcp-agents/chat/agent";
import { describe, expect, it, vi } from "vitest";
import { createVercelRealtimeRoute } from "../src/index";

const KEY = "sk-live-realtime-0123456789abcdefghij";
const URL_ = "https://demo.example/api/realtime";
const shopper = defineWebAgent({ id: "shopper", instructions: "Field Store sells mugs." });

/** A realtime source that mints without the network, counting its calls. */
function source() {
  const calls: unknown[] = [];
  const realtime = Object.assign(() => {}, {
    getToken: async (options: unknown) => {
      calls.push(options);
      return { token: "ek_short_lived", url: "wss://realtime.example.test/v1" };
    },
  }) as unknown as Experimental_RealtimeFactory;
  return { model: { realtime, model: "gpt-realtime", provider: "openai" }, calls };
}

const session = (headers: Record<string, string> = {}, agent = "shopper") =>
  new Request(`${URL_}?agent=${agent}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://demo.example", "x-forwarded-for": "1.2.3.4", ...headers },
    body: JSON.stringify({ sessionConfig: { tools: [] } }),
  });

describe("createVercelRealtimeRoute", () => {
  it("mints a same-origin session and never answers with the key", async () => {
    const { model } = source();
    const route = createVercelRealtimeRoute({ app: "rt", env: { OPENAI_API_KEY: KEY }, model, agents: [shopper] });
    const res = await route.POST(session());
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain(KEY);
  });

  it("refuses another origin before minting", async () => {
    const { model, calls } = source();
    const route = createVercelRealtimeRoute({ app: "rt-origin", env: {}, model, agents: [shopper] });
    expect((await route.POST(session({ origin: "https://evil.example" }))).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("limits requests per IP per minute (REALTIME_RATE_LIMIT_PER_MINUTE)", async () => {
    const { model } = source();
    const route = createVercelRealtimeRoute({ app: "rt-rate", env: { REALTIME_RATE_LIMIT_PER_MINUTE: "2" }, model, agents: [shopper] });
    expect((await route.POST(session())).status).toBe(200);
    expect((await route.POST(session())).status).toBe(200);
    expect((await route.POST(session())).status).toBe(429);
    expect((await route.POST(session({ "x-forwarded-for": "5.6.7.8" }))).status).toBe(200);
  });

  it("spends the daily budget only on sessions it mints (REALTIME_RATE_LIMIT_GLOBAL_DAILY)", async () => {
    const { model, calls } = source();
    const route = createVercelRealtimeRoute({ app: "rt-budget", env: { REALTIME_RATE_LIMIT_GLOBAL_DAILY: "1" }, model, agents: [shopper] });
    // refused by the handler anyway (an unknown agent, no agent at all): nothing spent
    for (let i = 0; i < 3; i++) expect((await route.POST(session({ "x-forwarded-for": `10.0.0.${i}` }, "nobody"))).status).toBe(400);
    expect((await route.GET(new Request(URL_, { headers: { origin: "https://demo.example" } }))).status).toBe(200);
    expect((await route.POST(session())).status).toBe(200);
    const refused = await route.POST(session({ "x-forwarded-for": "9.9.9.9" }));
    expect(refused.status).toBe(503);
    expect(calls).toHaveLength(1);
  });

  it("caps the session length and idle time from the env", async () => {
    const { model } = source();
    const route = createVercelRealtimeRoute({
      app: "rt-limits",
      env: { WEB_AGENTS_REALTIME_MAX_MINUTES: "2", WEB_AGENTS_REALTIME_IDLE_SECONDS: "15" },
      model,
    });
    const info = (await (await route.GET(new Request(URL_))).json()) as { limits: unknown };
    expect(info.limits).toEqual({ maxDurationMs: 120_000, idleMs: 15_000 });
  });

  it("answers GET without a key, naming none (R-MODEL-19)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const route = createVercelRealtimeRoute({ app: "rt-get", env: {} });
    const body = await (await route.GET(new Request(URL_))).json();
    expect(body).toMatchObject({ enabled: false });
    expect(JSON.stringify(body)).not.toMatch(/API_KEY/);
    expect(warn).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
