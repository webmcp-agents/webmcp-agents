import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { type AgentServerLimits, createMemoryLimitStore, type LimitStore, retryAfter } from "../src/server/limits";
import { chatRequest, mockModel } from "@webmcp-agents/testing/server";

const BASE = "http://localhost/api/agents";
const SECRET = "a-session-secret-of-at-least-32-chars!";

const serverWith = (limits: AgentServerLimits, session = false) => {
  const model = mockModel([{ text: "hi" }]);
  const server = createWebMCPAgentServer({
    models: { fast: model },
    limits,
    ...(session ? { env: { WEB_AGENTS_SESSION_SECRET: SECRET } } : { session: false as const, env: {} }),
  });
  return { server, model };
};
const chat = (ip = "1.2.3.4", headers: Record<string, string> = {}) =>
  chatRequest({ messages: ["hi"] }, { url: `${BASE}/chat`, headers: { "x-forwarded-for": `${ip}, 10.0.0.1`, ...headers } });
/** Send and drain: the stream is read so the model call finishes. */
const send = async (server: ReturnType<typeof serverWith>["server"], req: Request) => {
  const res = await server.fetch(req);
  await res.text();
  return res;
};

afterEach(() => vi.restoreAllMocks());

describe("limits (R-ACC-4)", () => {
  it("applies no limit without `limits`", async () => {
    const { server } = serverWith({});
    for (let i = 0; i < 5; i++) expect((await send(server, chat())).status).toBe(200);
  });

  it('`origin: "same"` refuses a POST without the server\'s own Origin, before anything else', async () => {
    const guard = vi.fn(() => undefined);
    const model = mockModel([{ text: "hi" }]);
    const server = createWebMCPAgentServer({ models: { fast: model }, limits: { origin: "same" }, guard, session: false, env: {} });
    expect((await server.fetch(chat())).status).toBe(403);
    expect((await server.fetch(chat("1.2.3.4", { origin: "https://evil.example" }))).status).toBe(403);
    expect(guard).not.toHaveBeenCalled();
    expect((await send(server, chat("1.2.3.4", { origin: "http://localhost" }))).status).toBe(200);
  });

  it("refuses a visitor over the minute with 429 and Retry-After, and serves other visitors", async () => {
    const { server, model } = serverWith({ perMinute: 2 });
    await send(server, chat());
    await send(server, chat());
    const refused = await server.fetch(chat());
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "rate_limited" });
    const seconds = Number(refused.headers.get("retry-after"));
    expect(seconds).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThanOrEqual(60);
    expect(model.calls).toHaveLength(2);
    expect((await send(server, chat("5.6.7.8"))).status).toBe(200);
  });

  it("refuses a visitor over the day", async () => {
    const { server } = serverWith({ perDay: 1 });
    await send(server, chat());
    const refused = await server.fetch(chat());
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeLessThanOrEqual(86_400);
  });

  it("refuses every visitor once the site's daily budget is spent", async () => {
    const { server } = serverWith({ daily: 2 });
    await send(server, chat("1.1.1.1"));
    await send(server, chat("2.2.2.2"));
    expect((await server.fetch(chat("3.3.3.3"))).status).toBe(429);
  });

  it("refuses a long session even below the visitor's limits", async () => {
    const { server } = serverWith({ perSession: 2, perMinute: 100 }, true);
    const cookie = (await server.fetch(new Request(BASE))).headers.get("set-cookie")!.split(";")[0]!;
    await send(server, chat("1.2.3.4", { cookie }));
    await send(server, chat("1.2.3.4", { cookie }));
    expect((await server.fetch(chat("1.2.3.4", { cookie }))).status).toBe(429);
    // a new session is served
    const fresh = (await server.fetch(new Request(BASE))).headers.get("set-cookie")!.split(";")[0]!;
    expect((await send(server, chat("1.2.3.4", { cookie: fresh }))).status).toBe(200);
  });

  it("never counts the manifest", async () => {
    const { server } = serverWith({ perMinute: 1 });
    for (let i = 0; i < 3; i++) expect((await server.fetch(new Request(BASE))).status).toBe(200);
    expect((await send(server, chat())).status).toBe(200);
  });

  it("refuses non-integer limits at start-up", () => {
    expect(() => serverWith({ perMinute: 0 })).toThrow(/limits.perMinute must be a positive integer/);
    expect(() => serverWith({ origin: "any" as "same" })).toThrow(/limits.origin/);
  });
});

describe("LimitStore (R-ACC-5)", () => {
  it("receives the documented keys, limits and windows", async () => {
    const hits: [string, number, number][] = [];
    const store: LimitStore = {
      hit(key, limit, windowMs) {
        hits.push([key, limit, windowMs]);
        return { ok: true };
      },
    };
    const { server } = serverWith({ perMinute: 30, perDay: 500, perSession: 150, daily: 3000, store }, true);
    const cookie = (await server.fetch(new Request(BASE))).headers.get("set-cookie")!.split(";")[0]!;
    await send(server, chat("9.9.9.9", { cookie }));
    expect(hits).toEqual([
      [expect.stringMatching(/^perSession:[\w-]{22}$/), 150, 86_400_000],
      ["perMinute:9.9.9.9", 30, 60_000],
      ["perDay:9.9.9.9", 500, 86_400_000],
      ["daily:site", 3000, 86_400_000],
    ]);
  });

  it("serves the request when the store throws, and logs it once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store: LimitStore = {
      hit: async () => {
        throw new Error("database unreachable");
      },
    };
    const { server } = serverWith({ perMinute: 1, store });
    expect((await send(server, chat())).status).toBe(200);
    expect((await send(server, chat())).status).toBe(200);
    const lines = warn.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("limit store failed"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("database unreachable");
  });

  it("counts in fixed windows in memory by default", async () => {
    let now = 0;
    const store = createMemoryLimitStore(() => now);
    expect(await store.hit("k", 1, 60_000)).toEqual({ ok: true });
    expect(await store.hit("k", 1, 60_000)).toEqual({ ok: false });
    now = 60_000;
    expect(await store.hit("k", 1, 60_000)).toEqual({ ok: true });
    expect(await store.hit("other", 1, 60_000)).toEqual({ ok: true });
  });

  it("says how long until the window ends", () => {
    expect(retryAfter(60_000, 59_500)).toBe(1);
    expect(retryAfter(60_000, 0)).toBe(60);
  });
});

describe("guard (R-ACC-6)", () => {
  it("runs after the origin check and before the session check", async () => {
    const order: string[] = [];
    const server = createWebMCPAgentServer({
      models: { fast: mockModel([]) },
      env: { WEB_AGENTS_SESSION_SECRET: SECRET },
      guard: (req) => {
        order.push("guard");
        return req.headers.get("x-blocked") ? new Response("no", { status: 403 }) : undefined;
      },
    });
    // a cross-site request never reaches the guard
    expect((await server.fetch(chat("1.2.3.4", { origin: "https://evil.example" }))).status).toBe(403);
    expect(order).toEqual([]);
    // a blocked network gets the guard's 403, not the session's 401
    expect((await server.fetch(chat("1.2.3.4", { "x-blocked": "1" }))).status).toBe(403);
    // the rest reach the session check
    expect((await server.fetch(chat())).status).toBe(401);
    expect(order).toEqual(["guard", "guard"]);
  });
});
