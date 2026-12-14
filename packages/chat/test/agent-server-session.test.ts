import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { CHALLENGE_HEADER } from "../src/server/challenge";
import { chatRequest, mockModel, readChatStream } from "@webmcp-agents/testing/server";

const SECRET = "a-session-secret-of-at-least-32-chars!";
const BASE = "http://localhost/api/agents";

const serverWith = (extra: Parameters<typeof createWebMCPAgentServer>[0] = {}) => {
  const model = mockModel([{ text: "hi" }]);
  return { model, server: createWebMCPAgentServer({ models: { fast: model }, env: { WEB_AGENTS_SESSION_SECRET: SECRET }, ...extra }) };
};
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0];
const chatWith = (cookie?: string) => chatRequest({ messages: ["hi"] }, { url: `${BASE}/chat`, headers: cookie ? { cookie } : {} });

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("sessions on the agent server (R-ACC-1)", () => {
  it("issues an httpOnly cookie scoped to the base path on the manifest GET", async () => {
    const { server } = serverWith();
    const res = await server.fetch(new Request(`${BASE}/`));
    const set = res.headers.get("set-cookie")!;
    expect(set).toMatch(/^web_agents_session=v1\./);
    expect(set).toContain("HttpOnly");
    expect(set).toContain("Path=/api/agents;");
  });

  it("serves a POST that carries it, and answers 401 session_required to one that does not", async () => {
    const { server, model } = serverWith();
    const refused = await server.fetch(chatWith());
    expect(refused.status).toBe(401);
    expect((await refused.json()).error).toBe("session_required");
    expect(model.calls).toHaveLength(0);
    const cookie = cookieOf(await server.fetch(new Request(BASE)));
    const parts = await readChatStream(await server.fetch(chatWith(cookie)));
    expect(parts.some((p) => p.type === "text-delta")).toBe(true);
  });

  it("refuses a forged cookie", async () => {
    const { server } = serverWith();
    const cookie = cookieOf(await server.fetch(new Request(BASE)))!;
    expect((await server.fetch(chatWith(`${cookie.slice(0, -2)}xx`))).status).toBe(401);
  });

  it("expires after 30 idle minutes, and after a day at most", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T10:00:00Z"));
    const { server } = serverWith();
    const cookie = cookieOf(await server.fetch(new Request(BASE)));
    vi.setSystemTime(new Date("2026-12-14T10:31:00Z"));
    expect((await server.fetch(chatWith(cookie))).status).toBe(401);

    // kept alive by requests, it is renewed with the base path, until the day is over
    vi.setSystemTime(new Date("2026-12-14T10:00:00Z"));
    let current = cookieOf(await server.fetch(new Request(BASE)));
    for (let minutes = 20; minutes <= 24 * 60 + 40; minutes += 20) {
      vi.setSystemTime(new Date(Date.parse("2026-12-14T10:00:00Z") + minutes * 60_000));
      const res = await server.fetch(chatWith(current));
      if (minutes < 24 * 60 + 20) {
        expect(res.status).toBe(200);
        await res.text();
        const renewed = res.headers.get("set-cookie");
        if (renewed) {
          expect(renewed).toContain("Path=/api/agents;");
          current = renewed.split(";")[0];
        }
      } else expect(res.status).toBe(401);
    }
  });

  it("throws at start-up in production without a secret, naming the variable (R-ACC-2, R-ACC-7)", () => {
    expect(() =>
      createWebMCPAgentServer({ models: { fast: mockModel([]) }, env: { NODE_ENV: "production", VERCEL_ENV: "preview" } }),
    ).toThrow(/WEB_AGENTS_SESSION_SECRET/);
    // a platform's variable is never read
    expect(() =>
      createWebMCPAgentServer({ models: { fast: mockModel([]) }, env: { NODE_ENV: "development", VERCEL_ENV: "production" } }),
    ).not.toThrow();
    vi.stubEnv("NODE_ENV", "production");
    expect(() => createWebMCPAgentServer({ models: { fast: mockModel([]) }, env: {} })).toThrow(/WEB_AGENTS_SESSION_SECRET/);
  });

  it("waits for the real start while a framework builds the app (a build evaluates the route with no secrets)", () => {
    const building = { NODE_ENV: "production", NEXT_PHASE: "phase-production-build" };
    expect(() => createWebMCPAgentServer({ models: { fast: mockModel([]) }, env: building })).not.toThrow();
    const serving = { NODE_ENV: "production", NEXT_PHASE: "phase-production-server" };
    expect(() => createWebMCPAgentServer({ models: { fast: mockModel([]) }, env: serving })).toThrow(/WEB_AGENTS_SESSION_SECRET/);
  });

  it("uses a random key in development and says so in one line", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const server = createWebMCPAgentServer({ models: { fast: mockModel([{ text: "hi" }]) }, env: {} });
    const lines = info.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("WEB_AGENTS_SESSION_SECRET"));
    expect(lines).toEqual([
      "[webmcp-agents] No WEB_AGENTS_SESSION_SECRET: sessions use a random key for this process and reset when the server restarts.",
    ]);
    const cookie = cookieOf(await server.fetch(new Request(BASE)));
    expect((await server.fetch(chatWith(cookie))).status).toBe(200);
  });

  it("turns off with `session: false`", async () => {
    const { server } = serverWith({ session: false });
    expect((await server.fetch(new Request(BASE))).headers.get("set-cookie")).toBeNull();
    expect((await server.fetch(chatWith())).status).toBe(200);
  });
});

describe("the challenge (R-ACC-3)", () => {
  const challenged = (verify: (token: string, req: Request) => boolean | Promise<boolean>) =>
    serverWith({ session: { challenge: { public: { siteKey: "site-1" }, verify } } });

  it("puts the public part in the manifest and starts a session once verify accepts the header's token", async () => {
    const verify = vi.fn((token: string) => token === "good-token");
    const { server } = challenged(verify);
    const res = await server.fetch(new Request(BASE, { headers: { [CHALLENGE_HEADER]: "good-token" } }));
    expect((await res.json()).session).toEqual({ required: true, challenge: { siteKey: "site-1" } });
    expect(verify).toHaveBeenCalledWith("good-token", expect.any(Request));
    expect((await server.fetch(chatWith(cookieOf(res)))).status).toBe(200);
  });

  it("issues no session when verify refuses, so posts answer 401", async () => {
    const { server, model } = challenged(() => false);
    const res = await server.fetch(new Request(BASE, { headers: { [CHALLENGE_HEADER]: "bad" } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await server.fetch(chatWith())).status).toBe(401);
    expect(model.calls).toHaveLength(0);
  });

  it("never calls verify without a token, and starts no session", async () => {
    const verify = vi.fn(() => true);
    const { server } = challenged(verify);
    const res = await server.fetch(new Request(BASE));
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  it("starts no session when verify throws, and says so once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { server } = challenged(() => {
      throw new Error("provider down");
    });
    for (let i = 0; i < 2; i++) {
      const res = await server.fetch(new Request(BASE, { headers: { [CHALLENGE_HEADER]: "t" } }));
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(warn.mock.calls.filter(([line]) => String(line).includes("Starting a session failed"))).toHaveLength(1);
  });

  it("names no vendor: the header is the library's own", () => {
    expect(CHALLENGE_HEADER).toBe("x-web-agents-challenge");
  });
});
