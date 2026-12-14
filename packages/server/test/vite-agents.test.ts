/**
 * `webMCPAgents({ entry })` (task 1.15, D14, R-SRV-11, R-SKILL-12, R-MODEL-14): `vite dev` serves the production
 * server file itself, loaded through Vite's SSR loader on each request, mounted where the file sits under `api/`, with
 * keys from `.env` server-side only, a refusal for a `VITE_*` secret, and the models checked when it starts.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { chatRequest, readChatStream } from "../src/testing";
import { createLogger, createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { _resetModelCache } from "../src/models";
import { webMCPAgents } from "../src/vite";
import { mountPathOf } from "../src/vite/mount-path";

const PACKAGES = resolve(import.meta.dirname, "../..");
const ENTRY = "./api/agents/[...path].ts";

/** A project folder inside this package (so the entry's bare imports resolve), removed after the tests. */
const project = mkdtempSync(join(import.meta.dirname, ".vite-agents-"));
afterAll(() => rmSync(project, { recursive: true, force: true }));

/** The server file and the module it imports (what the reload test edits). */
function writeProject(dir: string, reply: string, extra = "") {
  mkdirSync(join(dir, "api/agents"), { recursive: true });
  writeFileSync(join(dir, "api/agents/reply.ts"), `export const reply = ${JSON.stringify(reply)};\n`);
  writeFileSync(
    join(dir, ENTRY),
    `import { createWebMCPAgentServer, defineServerTool } from ${JSON.stringify(`${PACKAGES}/server/src/index.ts`)};
import { defineWebAgent } from ${JSON.stringify(`${PACKAGES}/core/src/agent/index.ts`)};
import { mockModel, text } from ${JSON.stringify(`${PACKAGES}/server/src/testing/index.ts`)};
import { reply } from "./reply";

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["add_to_cart"] });
export default createWebMCPAgentServer({
  agents: [shopper],
  models: { fast: mockModel([text(\`\${reply} \${process.env.WEB_AGENTS_TEST_GREETING ?? "no env"}\`)]) },
  ${extra}
});
`,
  );
}

/** Every dev server a test started; the shared one (`beforeAll`) closes after all, the others after their test. */
const servers: ViteDevServer[] = [];
let shared: ViteDevServer | undefined;
afterEach(async () => {
  for (const s of servers.splice(0)) if (s !== shared) await s.close();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await shared?.close();
});

async function start(root: string, logger = createLogger("silent")): Promise<string> {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    customLogger: logger,
    server: { port: 0, host: "127.0.0.1", watch: { usePolling: true, interval: 50 } },
    ssr: { resolve: { conditions: ["@webmcp-agents/source"] } },
    plugins: [webMCPAgents({ entry: ENTRY })],
  });
  servers.push(server);
  await server.listen();
  return `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
}

/** One chat step's text, from the page's origin with the session cookie the manifest set. */
async function say(base: string, cookie: string): Promise<string> {
  const req = chatRequest({ messages: ["hi"], agent: "shopper" }, { url: `${base}/api/agents/chat`, headers: { cookie, origin: base } });
  const res = await fetch(req.url, { method: "POST", headers: req.headers, body: await req.text() });
  expect(res.status).toBe(200);
  const parts = await readChatStream(res);
  return parts
    .filter((p) => p.type === "text-delta")
    .map((p) => (p as { delta: string }).delta)
    .join("");
}

describe("webMCPAgents", () => {
  let base: string;
  let cookie: string;
  beforeAll(async () => {
    writeProject(project, "Version one.");
    // keys come from the project's .env, server-side only
    writeFileSync(join(project, ".env"), "WEB_AGENTS_TEST_GREETING=from-dotenv\nVITE_PUBLIC_TITLE=Field Store\n");
    base = await start(project);
    shared = servers[0];
  });

  it("serves the manifest at the entry's mount path and starts the session on the dev server's origin", async () => {
    const res = await fetch(`${base}/api/agents`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ version: 1, agents: ["shopper"], chat: { enabled: true } });
    const set = res.headers.get("set-cookie")!;
    expect(set).toMatch(/Path=\/api\/agents/);
    cookie = set.split(";")[0]!;
    // a path that only starts like the mount is not the server's
    expect((await fetch(`${base}/api/agents-other`)).status).toBe(404);
  });

  it("answers a chat step with the entry's model, which read its key from .env (never a VITE_ one)", async () => {
    expect(await say(base, cookie)).toBe("Version one. from-dotenv");
    expect(process.env.WEB_AGENTS_TEST_GREETING).toBe("from-dotenv");
    expect(process.env.VITE_PUBLIC_TITLE).toBeUndefined();
  });

  it("serves the edited code on the next request, without a restart", async () => {
    writeFileSync(join(project, "api/agents/reply.ts"), `export const reply = "Version two.";\n`);
    await vi.waitFor(async () => expect(await say(base, cookie)).toBe("Version two. from-dotenv"), { timeout: 5000, interval: 100 });
  });
});

describe("webMCPAgents at start", () => {
  it("refuses to start when a VITE_* variable is named like a secret", async () => {
    const dir = mkdtempSync(join(import.meta.dirname, ".vite-agents-"));
    try {
      writeProject(dir, "x");
      writeFileSync(join(dir, ".env"), "VITE_OPENAI_API_KEY=sk-oops\n");
      await expect(start(dir)).rejects.toThrow(/VITE_OPENAI_API_KEY/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("checks the server's models against the provider's list and warns, key masked (R-MODEL-14)", async () => {
    _resetModelCache();
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.startsWith("https://api.groq.com/")
        ? Promise.resolve(Response.json({ data: [{ id: "llama-3.3-70b-versatile" }] }))
        : realFetch(input, init);
    });
    const dir = mkdtempSync(join(import.meta.dirname, ".vite-agents-"));
    try {
      mkdirSync(join(dir, "api/agents"), { recursive: true });
      // the entry's one model: a mistyped Groq id
      writeFileSync(
        join(dir, ENTRY),
        `import { createWebMCPAgentServer } from ${JSON.stringify(`${PACKAGES}/server/src/index.ts`)};
export default createWebMCPAgentServer({
  models: { fast: { provider: "groq", model: "llama-3.3-70b" } },
  env: { GROQ_API_KEY: "gsk_viteagents0123456789" },
  session: false,
});
`,
      );
      const warnings: string[] = [];
      const logger = createLogger("silent");
      logger.warn = (msg) => void warnings.push(msg);
      await start(dir, logger);
      await vi.waitFor(() => expect(warnings.join("\n")).toContain("Did you mean groq/llama-3.3-70b-versatile?"), { timeout: 5000 });
      expect(warnings.join("")).not.toContain("gsk_viteagents0123456789");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("mountPathOf", () => {
  it.each([
    ["./api/agents/[...path].ts", "/api/agents"],
    ["api/assistant/[[...parts]].ts", "/api/assistant"],
    ["src/api/v2/agents/index.ts", "/api/v2/agents"],
    ["api/agents.ts", "/api/agents"],
    ["server/agents.ts", "/api/agents"],
    ["api/[...path].ts", "/api"],
  ])("%s → %s", (entry, path) => {
    expect(mountPathOf(entry)).toBe(path);
  });
});
