import { afterEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { createWebMCPAgentServer } from "../src/agent-server";

const checkout = defineWebAgent({ id: "checkout", instructions: "Pay." });
const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", agents: [checkout] });
const KEYS = {
  OPENAI_API_KEY: "sk-openai-value-0123456789abcdef",
  ANTHROPIC_API_KEY: "sk-ant-value-0123456789abcdef",
  WEB_AGENTS_SESSION_SECRET: "a-session-secret-of-at-least-32-chars!",
};
const models = {
  fast: { provider: "openai", model: "luna-5.6" },
  smart: { provider: "anthropic", model: "claude-sonnet-5-5" },
} as const;

afterEach(() => vi.restoreAllMocks());

const read = async (server: ReturnType<typeof createWebMCPAgentServer>) =>
  (await server.fetch(new Request("http://localhost/api/agents"))).json();

describe("the manifest (R-MAN-1, R-MAN-3)", () => {
  it("describes a full server", async () => {
    const server = createWebMCPAgentServer({
      agents: [shopper],
      models,
      voice: {
        transcription: { model: "openai/gpt-4o-transcribe" },
        speech: { model: "openai/gpt-4o-mini-tts" },
        realtime: { model: "openai/gpt-realtime" },
      },
      session: { challenge: { public: { siteKey: "site-key-1" }, verify: () => true } },
      env: KEYS,
    });
    expect(await read(server)).toEqual({
      version: 1,
      agents: ["shopper", "checkout"],
      chat: { enabled: true, models: ["fast", "smart"], default: "fast" },
      transcription: { enabled: true, maxDurationMs: 60000 },
      speech: { enabled: true },
      realtime: { enabled: true, provider: "openai" },
      telemetry: { enabled: false },
      session: { required: true, challenge: { siteKey: "site-key-1" } },
    });
  });

  it("says every voice feature is off without `voice`, and sessions are not required with `session: false`", async () => {
    const manifest = await read(createWebMCPAgentServer({ agents: [shopper], models, session: false, env: KEYS }));
    expect(manifest).toMatchObject({
      transcription: { enabled: false },
      speech: { enabled: false },
      realtime: { enabled: false },
      session: { required: false },
    });
    expect(manifest.session.challenge).toBeUndefined();
  });

  it("lists names, never a provider, a model id, a key or a key's name", async () => {
    const text = JSON.stringify(await read(createWebMCPAgentServer({ models, env: KEYS })));
    for (const secret of ["anthropic", "claude-sonnet-5-5", "openai", "luna-5.6", "API_KEY", ...Object.values(KEYS)]) {
      expect(text).not.toContain(secret);
    }
  });

  it("leaves the model names out with `manifest: { models: false }`", async () => {
    const manifest = await read(createWebMCPAgentServer({ models, manifest: { models: false }, env: KEYS }));
    expect(manifest.chat).toEqual({ enabled: true });
  });

  it("is readable without a session, and starts one", async () => {
    const res = await createWebMCPAgentServer({ models, env: KEYS }).fetch(new Request("http://localhost/api/agents"));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^web_agents_session=v1\./);
  });

  it("names a missing key once in the log and reports the feature off", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = createWebMCPAgentServer({
      models: { fast: models.fast },
      voice: { speech: { model: "openai/gpt-4o-mini-tts" } },
      session: false,
      env: {},
    });
    await read(server);
    await read(server);
    expect(await read(server)).toMatchObject({ chat: { enabled: false }, speech: { enabled: false } });
    const lines = warn.mock.calls.map(([line]) => String(line));
    expect(lines.filter((line) => line.includes('model "fast" is off') && line.includes("OPENAI_API_KEY"))).toHaveLength(1);
    expect(lines.filter((line) => line.includes("speech is off") && line.includes("OPENAI_API_KEY"))).toHaveLength(1);
  });

  it("hands `onSecret` each key value it reads, once", () => {
    const onSecret = vi.fn();
    createWebMCPAgentServer({ models, env: { ...KEYS, GROQ_API_KEY: KEYS.OPENAI_API_KEY }, onSecret });
    expect(onSecret.mock.calls.map(([value]) => value).sort()).toEqual(Object.values(KEYS).sort());
  });
});
