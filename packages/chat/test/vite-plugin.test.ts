import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger, createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "../src/agent";
import { _resetModelCache } from "../src/server/models";
import { webAgentsChatDev } from "../src/vite";

const realFetch = globalThis.fetch;
const PROVIDER_URL = /^https:\/\/api\.(groq\.com|node\.humain\.com)\//;
/** `fetch` with the providers' model lists answered by `answer`; every other URL (the dev server) goes through. */
function stubProviderFetch(answer: (url: string) => Response | Promise<Response>) {
  const calls = vi.fn(answer);
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    return PROVIDER_URL.test(url) ? calls(url) : realFetch(input, init);
  });
  return calls;
}

let server: ViteDevServer;
let base: string;

beforeAll(async () => {
  server = await createServer({
    configFile: false,
    root: mkdtempSync(join(tmpdir(), "wa-chat-")),
    logLevel: "silent",
    server: { port: 0, host: "127.0.0.1" },
    plugins: [
      webAgentsChatDev({
        handler: async (req) => {
          const url = new URL(req.url);
          if (url.searchParams.has("cookies")) {
            const headers = new Headers({ "content-type": "application/json" });
            headers.append("set-cookie", "a=1; Path=/api/chat; HttpOnly");
            headers.append("set-cookie", "b=2; Path=/api/chat; HttpOnly");
            return new Response(JSON.stringify({ cookie: req.headers.get("cookie") }), { headers });
          }
          if (url.searchParams.has("stream")) {
            const enc = new TextEncoder();
            return new Response(
              new ReadableStream({
                start(c) {
                  c.enqueue(enc.encode("data: one\n\n"));
                  c.enqueue(enc.encode("data: two\n\n"));
                  c.close();
                },
              }),
              { headers: { "content-type": "text/event-stream" } },
            );
          }
          return Response.json({ method: req.method, path: url.pathname, body: req.method === "POST" ? await req.text() : null });
        },
      }),
    ],
  });
  await server.listen();
  base = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
});

afterAll(() => server.close());

describe("webAgentsChatDev", () => {
  it("passes requests to the handler with the full path and body", async () => {
    const res = await fetch(`${base}/api/chat`, { method: "POST", body: '{"hi":1}' });
    expect(await res.json()).toEqual({ method: "POST", path: "/api/chat", body: '{"hi":1}' });
    expect(await (await fetch(`${base}/api/chat`)).json()).toMatchObject({ method: "GET", path: "/api/chat" });
  });

  it("passes every Set-Cookie out and the Cookie header in (chat sessions)", async () => {
    const res = await fetch(`${base}/api/chat?cookies`, { headers: { cookie: "web_agents_session=v1.x" } });
    expect(res.headers.getSetCookie()).toEqual(["a=1; Path=/api/chat; HttpOnly", "b=2; Path=/api/chat; HttpOnly"]);
    expect(await res.json()).toEqual({ cookie: "web_agents_session=v1.x" });
  });

  it("streams the response body through", async () => {
    const res = await fetch(`${base}/api/chat?stream`);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(await res.text()).toBe("data: one\n\ndata: two\n\n");
  });

  it("leaves other paths to Vite", async () => {
    expect((await fetch(`${base}/api/chat-other`)).status).toBe(404);
    expect((await fetch(`${base}/api/other`)).status).toBe(404);
  });
});

describe("webAgentsChatDev secret guard", () => {
  const rootWith = (env: string): string => {
    const root = mkdtempSync(join(tmpdir(), "wa-chat-env-"));
    writeFileSync(join(root, ".env.local"), env);
    return root;
  };
  const start = (root: string, secretGuard?: boolean) =>
    createServer({
      configFile: false,
      root,
      logLevel: "silent",
      server: { port: 0, host: "127.0.0.1" },
      plugins: [webAgentsChatDev({ handler: async () => new Response("ok"), secretGuard })],
    });

  it("refuses to start when a VITE_ variable looks like a secret", async () => {
    await expect(start(rootWith("VITE_OPENAI_API_KEY=sk-test\nVITE_PUBLIC_FLAG=1\n"))).rejects.toThrow(/VITE_OPENAI_API_KEY/);
  });

  it.each(["VITE_HUMAIN_NODE_API_KEY", "VITE_GROQ_API_KEY"])("refuses to start with %s", async (name) => {
    await expect(start(rootWith(`${name}=k\n`))).rejects.toThrow(new RegExp(name));
  });

  it("lets public VITE_ variables and server-side keys through, and can be switched off", async () => {
    const ok = await start(rootWith("VITE_PUBLIC_FLAG=1\nANTHROPIC_API_KEY=sk-test\n"));
    await ok.close();
    const off = await start(rootWith("VITE_X_TOKEN=abc\n"), false);
    await off.close();
  });
});

describe("webAgentsChatDev default handler", () => {
  it("registers the page's agents and forwards provider keys from .env files", async () => {
    const root = mkdtempSync(join(tmpdir(), "wa-chat-agents-"));
    writeFileSync(join(root, ".env.local"), "OPENAI_API_KEY=k\nWEB_AGENTS_MODEL=openai/gpt-5.5\n");
    const dev = await createServer({
      configFile: false,
      root,
      logLevel: "silent",
      server: { port: 0, host: "127.0.0.1" },
      plugins: [webAgentsChatDev({ agents: [defineWebAgent({ id: "shopper", instructions: "s" })] })],
    });
    await dev.listen();
    const port = (dev.httpServer!.address() as AddressInfo).port;
    expect(await (await fetch(`http://127.0.0.1:${port}/api/chat`)).json()).toEqual({
      enabled: true,
      model: "openai/gpt-5.5",
      provider: "openai",
      agents: ["shopper"],
    });
    await dev.close();
  });
});

describe("webAgentsChatDev default handler: humain and groq keys", () => {
  // the dev server checks the model against the provider's list at start: never the network in a test
  beforeEach(() => void stubProviderFetch(() => new Response("", { status: 503 })));
  afterEach(() => {
    vi.unstubAllGlobals();
    _resetModelCache();
  });

  it.each([
    ["HUMAIN_NODE_API_KEY", "humain/humain-m3", "humain"],
    ["GROQ_API_KEY", "groq/openai/gpt-oss-120b", "groq"],
  ])("passes %s from .env.local to the handler", async (key, model, provider) => {
    const root = mkdtempSync(join(tmpdir(), "wa-chat-hosts-"));
    writeFileSync(join(root, ".env.local"), `${key}=k\nWEB_AGENTS_MODEL=${model}\n`);
    const dev = await createServer({
      configFile: false,
      root,
      logLevel: "silent",
      server: { port: 0, host: "127.0.0.1" },
      plugins: [webAgentsChatDev()],
    });
    await dev.listen();
    const port = (dev.httpServer!.address() as AddressInfo).port;
    expect(await (await fetch(`http://127.0.0.1:${port}/api/chat`)).json()).toEqual({ enabled: true, model, provider, agents: [] });
    await dev.close();
  });
});

describe("webAgentsChatDev: the model check at start", () => {
  const groqList = () => Response.json({ data: [{ id: "llama-3.3-70b-versatile" }, { id: "openai/gpt-oss-120b" }] });
  const servers: ViteDevServer[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => s.close()));
    vi.unstubAllGlobals();
    _resetModelCache();
  });

  /** A dev server whose logger records warnings; `.env.local` holds `env`. */
  const start = async (env: string, agents: NonNullable<Parameters<typeof webAgentsChatDev>[0]>["agents"] = []) => {
    const root = mkdtempSync(join(tmpdir(), "wa-chat-check-"));
    writeFileSync(join(root, ".env.local"), env);
    const warnings: string[] = [];
    const customLogger = createLogger("silent");
    customLogger.warn = (msg) => void warnings.push(msg);
    servers.push(
      await createServer({
        configFile: false,
        root,
        customLogger,
        server: { port: 0, host: "127.0.0.1" },
        plugins: [webAgentsChatDev({ agents })],
      }),
    );
    return warnings;
  };

  it("warns about an unknown default model and an agent's, with suggestions, from one model list", async () => {
    const fetch = stubProviderFetch(groqList);
    const sub = defineWebAgent({ id: "fast", instructions: "f", model: "groq/gpt-oss-120b" });
    const warnings = await start("GROQ_API_KEY=gsk_vite0123456789\nWEB_AGENTS_MODEL=groq/llama-3.3-70b\n", [
      defineWebAgent({ id: "shopper", instructions: "s", agents: [sub] }),
    ]);
    await vi.waitFor(() => expect(warnings).toHaveLength(2));
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("groq/llama-3.3-70b is not in Groq's model list for this key. Did you mean groq/llama-3.3-70b-versatile?"),
        expect.stringContaining("groq/gpt-oss-120b is not in Groq's model list for this key. Did you mean groq/openai/gpt-oss-120b?"),
      ]),
    );
    expect(warnings.join("")).not.toContain("gsk_vite0123456789");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ok", groqList],
    ["unverified", () => new Response("", { status: 500 })],
  ])("is silent when the check is %s", async (_, answer) => {
    const fetch = stubProviderFetch(answer);
    const warnings = await start("GROQ_API_KEY=gsk_vite0123456789\nWEB_AGENTS_MODEL=groq/llama-3.3-70b-versatile\n");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(warnings).toEqual([]);
  });

  it("checks nothing for a custom handler", async () => {
    const fetch = stubProviderFetch(groqList);
    const root = mkdtempSync(join(tmpdir(), "wa-chat-check-"));
    writeFileSync(join(root, ".env.local"), "GROQ_API_KEY=k\nWEB_AGENTS_MODEL=groq/nope\n");
    servers.push(
      await createServer({
        configFile: false,
        root,
        logLevel: "silent",
        plugins: [webAgentsChatDev({ handler: async () => new Response("ok") })],
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });
});
