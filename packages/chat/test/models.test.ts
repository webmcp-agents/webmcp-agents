import { APICallError, jsonSchema, type LanguageModel, streamText, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  _resetModelCache,
  checkModel,
  displayName,
  listModels,
  maskProviderKeys,
  modelAvailability,
  ModelUnavailableError,
  PROVIDERS,
  parseModelId,
  parseVoiceModelId,
  providerOptionsFor,
  providersFor,
  type ReasoningLevel,
  resolveModel,
  resolveRealtimeModel,
  resolveSpeechModel,
  resolveTranscriptionModel,
  voiceModelAvailability,
} from "../src/server/models";

afterEach(() => {
  vi.doUnmock("@ai-sdk/openai");
  vi.doUnmock("@openrouter/ai-sdk-provider");
  vi.doUnmock("@ai-sdk/openai-compatible");
  vi.doUnmock("@ai-sdk/groq");
  vi.doUnmock("@ai-sdk/elevenlabs");
  vi.doUnmock("@ai-sdk/deepgram");
  vi.resetModules();
  vi.unstubAllGlobals();
  _resetModelCache();
});

describe("parseModelId", () => {
  it("splits at the first slash; a bare id is Anthropic's; an unknown prefix goes to the gateway", () => {
    expect(parseModelId("openai/gpt-5.5")).toEqual({ provider: "openai", model: "gpt-5.5", id: "openai/gpt-5.5" });
    expect(parseModelId("openrouter/anthropic/claude-opus-5.5")).toMatchObject({
      provider: "openrouter",
      model: "anthropic/claude-opus-5.5",
    });
    expect(parseModelId("claude-opus-5-5")).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(parseModelId("acme/zed-1")).toMatchObject({ provider: "gateway", model: "acme/zed-1" });
    expect(() => parseModelId("openai/")).toThrow(/no model/);
  });
});

describe("modelAvailability", () => {
  it("is enabled with the provider's key, names the key(s) otherwise", () => {
    expect(modelAvailability("openai/gpt-5.5", { OPENAI_API_KEY: "k" })).toMatchObject({
      enabled: true,
      provider: "openai",
      viaGateway: false,
    });
    const off = modelAvailability("openai/gpt-5.5", {});
    expect(off).toMatchObject({ enabled: false, provider: "openai", missingEnv: ["OPENAI_API_KEY", "AI_GATEWAY_API_KEY"] });
    expect(off.message).toBe("Set OPENAI_API_KEY or AI_GATEWAY_API_KEY on the server to use openai/gpt-5.5.");
    expect(modelAvailability("anthropic/claude-opus-5-5", {}).message).toContain("ANTHROPIC_API_KEY");
  });

  it("falls back to the gateway for slash ids only, never for bare or openrouter ids", () => {
    const gw = { AI_GATEWAY_API_KEY: "g" };
    expect(modelAvailability("openai/gpt-5.5", gw)).toMatchObject({ enabled: true, provider: "openai", viaGateway: true });
    expect(modelAvailability("acme/zed-1", gw)).toMatchObject({ enabled: true, provider: "gateway", viaGateway: true });
    expect(modelAvailability("claude-opus-5-5", gw)).toMatchObject({ enabled: false, missingEnv: ["ANTHROPIC_API_KEY"] });
    expect(modelAvailability("openrouter/openai/gpt-5.5", gw)).toMatchObject({ enabled: false, missingEnv: ["OPENROUTER_API_KEY"] });
    expect(modelAvailability("acme/zed-1", {}).message).toContain("AI_GATEWAY_API_KEY");
  });

  it("suggests the openrouter form when only that key is set", () => {
    expect(modelAvailability("claude-opus-5-5", { OPENROUTER_API_KEY: "o" }).message).toContain("openrouter/anthropic/claude-opus-5.5");
  });
});

describe("resolveModel", () => {
  it("loads the provider package once per key and builds the model", async () => {
    const createOpenAI = vi.fn((_: { apiKey: string }) => (id: string) => ({ modelId: id, provider: "openai.responses" }));
    vi.doMock("@ai-sdk/openai", () => ({ createOpenAI }));
    const a = await resolveModel("openai/gpt-5.5", { OPENAI_API_KEY: "k" });
    const b = await resolveModel("openai/gpt-5.5-mini", { OPENAI_API_KEY: "k" });
    expect(a).toMatchObject({ provider: "openai", model: { modelId: "gpt-5.5" } });
    expect(b).toMatchObject({ model: { modelId: "gpt-5.5-mini" } });
    expect(createOpenAI).toHaveBeenCalledTimes(1);
    expect(createOpenAI).toHaveBeenCalledWith({ apiKey: "k" });
  });

  it("passes OpenRouter the vendor-qualified model id", async () => {
    const createOpenRouter = vi.fn(() => (id: string) => ({ modelId: id }));
    vi.doMock("@openrouter/ai-sdk-provider", () => ({ createOpenRouter }));
    const r = await resolveModel("openrouter/deepseek/deepseek-v4", { OPENROUTER_API_KEY: "o" });
    expect(r).toMatchObject({ provider: "openrouter", model: { modelId: "deepseek/deepseek-v4" } });
  });

  it("rejects with a readable error when the key or the package is missing", async () => {
    await expect(resolveModel("openai/gpt-5.5", {})).rejects.toMatchObject({ code: "missing_env", message: /OPENAI_API_KEY/ });
    vi.doMock("@ai-sdk/openai", () => {
      throw Object.assign(new Error("Cannot find package '@ai-sdk/openai'"), { code: "ERR_MODULE_NOT_FOUND" });
    });
    const err = await resolveModel("openai/gpt-5.5", { OPENAI_API_KEY: "k" }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err).toMatchObject({ code: "missing_package", message: /Install @ai-sdk\/openai/ });
  });

  it("uses the gateway for a slash id without the provider's key", async () => {
    const r = await resolveModel("openai/gpt-5.5", { AI_GATEWAY_API_KEY: "g" });
    expect(r.provider).toBe("openai");
    expect((r.model as { modelId: string }).modelId).toBe("openai/gpt-5.5");
  });
});

describe("providerOptionsFor", () => {
  it("spells each provider's reasoning knob its own way", () => {
    expect(providerOptionsFor("anthropic", "low")).toEqual({ anthropic: { effort: "low", fallbacks: "default" } });
    expect(providerOptionsFor("anthropic", "off")).toEqual({ anthropic: { effort: "low", fallbacks: "default" } });
    expect(providerOptionsFor("openai", "high")).toEqual({ openai: { reasoningEffort: "high", reasoningSummary: "auto" } });
    expect(providerOptionsFor("openai", "off")).toEqual({ openai: { reasoningEffort: "minimal", reasoningSummary: "auto" } });
    expect(providerOptionsFor("google", "medium")).toEqual({
      google: { thinkingConfig: { thinkingLevel: "medium", includeThoughts: true } },
    });
    expect(providerOptionsFor("deepseek", "medium")).toBeUndefined();
    expect(providerOptionsFor("deepseek", "high")).toEqual({ deepseek: { reasoningEffort: "high" } });
    expect(providerOptionsFor("openrouter", "low")).toEqual({ openrouter: { reasoning: { effort: "low" } } });
    expect(providerOptionsFor("openrouter", "off")).toBeUndefined();
    // through the gateway, the upstream provider's object keyed by the id's prefix
    expect(providerOptionsFor("gateway", "low", "openai/gpt-5.5")).toEqual({
      openai: { reasoningEffort: "low", reasoningSummary: "auto" },
    });
    expect(providerOptionsFor("gateway", "low", "acme/zed")).toBeUndefined();
  });
});

describe("displayName", () => {
  it("reads like a product name", () => {
    expect(displayName("anthropic/claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(displayName("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(displayName("openai/gpt-5.5")).toBe("GPT-5.5");
    expect(displayName("openai/gpt-5.5-mini")).toBe("GPT-5.5 Mini");
    expect(displayName("openrouter/deepseek/deepseek-v4")).toBe("DeepSeek V4 via OpenRouter");
    expect(displayName("google/gemini-3-pro")).toBe("Gemini 3 Pro");
  });
});

describe("displayName: hosts, version join, casing (D5)", () => {
  it.each([
    ["humain/humain-m3", "HUMAIN M3"],
    ["humain/humain-m3-research-preview", "HUMAIN M3 Research Preview"],
    ["humain/meta-llama/llama-3.3-70b-instruct", "Llama 3.3 70B Instruct via HUMAIN"],
    ["groq/llama-3.3-70b-versatile", "Llama 3.3 70B Versatile via Groq"],
    ["groq/llama-3.1-8b-instant", "Llama 3.1 8B Instant via Groq"],
    ["groq/openai/gpt-oss-120b", "GPT-OSS 120B via Groq"],
    ["groq/qwen/qwen3.8-27b", "Qwen3.8 27B via Groq"],
    ["groq/minimaxai/minimax-m2.7", "MiniMax M2.7 via Groq"],
  ])("%s → %s", (id, name) => {
    expect(displayName(id)).toBe(name);
  });

  it("joins only two adjacent one- or two-digit tokens", () => {
    expect(displayName("claude-3-5-sonnet-20241022")).toBe("Claude 3.5 Sonnet 20241022");
    expect(displayName("openai/gpt-5-mini")).toBe("GPT-5 Mini");
  });
});

// ---------- HUMAIN Node and Groq (12.1–12.4, 12.6) ----------

const LEVELS: ReasoningLevel[] = ["off", "low", "medium", "high"];
const HUMAIN_URL = "https://api.node.humain.com/v1";
const notFound = (pkg: string) => () => {
  throw Object.assign(new Error(`Cannot find package '${pkg}'`), { code: "ERR_MODULE_NOT_FOUND" });
};

describe("parseModelId: humain and groq", () => {
  it("keeps everything after the first slash as the provider-side model", () => {
    expect(parseModelId("humain/humain-m3")).toEqual({ provider: "humain", model: "humain-m3", id: "humain/humain-m3" });
    expect(parseModelId("groq/llama-3.3-70b-versatile")).toEqual({
      provider: "groq",
      model: "llama-3.3-70b-versatile",
      id: "groq/llama-3.3-70b-versatile",
    });
    expect(parseModelId("groq/openai/gpt-oss-120b")).toEqual({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      id: "groq/openai/gpt-oss-120b",
    });
    expect(parseModelId("humain/vendor/model-x")).toMatchObject({ provider: "humain", model: "vendor/model-x" });
  });

  it("throws for a prefix with no model", () => {
    expect(() => parseModelId("humain/")).toThrow(/no model/);
    expect(() => parseModelId("groq/")).toThrow(/no model/);
  });
});

describe("modelAvailability: humain and groq", () => {
  const cases = [
    ["humain/humain-m3", "humain", "HUMAIN_NODE_API_KEY"],
    ["groq/llama-3.3-70b-versatile", "groq", "GROQ_API_KEY"],
  ] as const;

  it.each(cases)("%s is enabled with its key", (id, provider, key) => {
    expect(modelAvailability(id, { [key]: "k" })).toEqual({
      enabled: true,
      provider,
      missingEnv: [],
      message: "",
      viaGateway: false,
      hint: "",
    });
  });

  it.each(cases)("%s without its key names only that key", (id, provider, key) => {
    const off = modelAvailability(id, {});
    expect(off).toEqual({
      enabled: false,
      provider,
      missingEnv: [key],
      message: `Set ${key} on the server to use ${id}.`,
      viaGateway: false,
      hint: "",
    });
    expect(off.message).not.toMatch(/gateway|openrouter/i);
  });

  it.each(cases)("%s stays disabled with only a gateway key or a Vercel OIDC token", (id, _provider, key) => {
    for (const env of [{ AI_GATEWAY_API_KEY: "g" }, { VERCEL_OIDC_TOKEN: "t" }]) {
      expect(modelAvailability(id, env)).toMatchObject({ enabled: false, viaGateway: false, missingEnv: [key] });
    }
  });

  it.each(cases)("%s uses the provider's own key when a gateway key is set too", (id, provider, key) => {
    expect(modelAvailability(id, { [key]: "k", AI_GATEWAY_API_KEY: "g" })).toMatchObject({ enabled: true, provider, viaGateway: false });
  });

  it.each(cases)("%s reads an empty-string key as missing", (id, _provider, key) => {
    expect(modelAvailability(id, { [key]: "" })).toMatchObject({ enabled: false, missingEnv: [key] });
  });

  it("never suggests the OpenRouter form for a slash id", () => {
    for (const [id] of cases) expect(modelAvailability(id, { OPENROUTER_API_KEY: "o" }).message).not.toContain("openrouter");
  });

  it("explains how a bare id is read, except for a Claude id", () => {
    expect(modelAvailability("humain-m3", {}).message).toBe(
      "Set ANTHROPIC_API_KEY on the server to use humain-m3. A bare id is read as an Anthropic model; write `<provider>/<model>` for another provider.",
    );
    expect(modelAvailability("llama-3.3-70b-versatile", {}).message).toContain("A bare id is read as an Anthropic model");
    expect(modelAvailability("claude-opus-5-5", {}).message).toBe("Set ANTHROPIC_API_KEY on the server to use claude-opus-5-5.");
  });

  it("leaves openai/ and openrouter/ ids as they were", () => {
    expect(modelAvailability("openai/gpt-5.5", { AI_GATEWAY_API_KEY: "g" })).toEqual({
      enabled: true,
      provider: "openai",
      missingEnv: [],
      message: "",
      viaGateway: true,
      hint: "",
    });
    expect(modelAvailability("openai/gpt-5.5", {})).toMatchObject({
      enabled: false,
      missingEnv: ["OPENAI_API_KEY", "AI_GATEWAY_API_KEY"],
      message: "Set OPENAI_API_KEY or AI_GATEWAY_API_KEY on the server to use openai/gpt-5.5.",
    });
    expect(modelAvailability("openrouter/openai/gpt-5.5", { AI_GATEWAY_API_KEY: "g" })).toEqual({
      enabled: false,
      provider: "openrouter",
      missingEnv: ["OPENROUTER_API_KEY"],
      message: "Set OPENROUTER_API_KEY on the server to use openrouter/openai/gpt-5.5.",
      viaGateway: false,
      hint: "",
    });
  });
});

describe("resolveModel: humain and groq", () => {
  it("builds one HUMAIN Node client per key, on Node's Chat Completions base URL", async () => {
    const createOpenAICompatible = vi.fn((_: Record<string, unknown>) => (id: string) => ({ modelId: id }));
    vi.doMock("@ai-sdk/openai-compatible", () => ({ createOpenAICompatible }));
    const a = await resolveModel("humain/humain-m3", { HUMAIN_NODE_API_KEY: "k" });
    const b = await resolveModel("humain/vendor/model-x", { HUMAIN_NODE_API_KEY: "k" });
    expect(a).toMatchObject({ provider: "humain", model: { modelId: "humain-m3" } });
    expect(b).toMatchObject({ provider: "humain", model: { modelId: "vendor/model-x" } });
    expect(createOpenAICompatible).toHaveBeenCalledTimes(1);
    expect(createOpenAICompatible).toHaveBeenCalledWith({ name: "humain", baseURL: HUMAIN_URL, apiKey: "k", includeUsage: true });
    await resolveModel("humain/humain-m3", { HUMAIN_NODE_API_KEY: "k2" });
    expect(createOpenAICompatible).toHaveBeenCalledTimes(2);
    expect(createOpenAICompatible).toHaveBeenLastCalledWith({ name: "humain", baseURL: HUMAIN_URL, apiKey: "k2", includeUsage: true });
  });

  it("builds Groq with its key and sends a vendor-qualified id intact", async () => {
    const createGroq = vi.fn((_: { apiKey: string }) => (id: string) => ({ modelId: id }));
    vi.doMock("@ai-sdk/groq", () => ({ createGroq }));
    const bare = await resolveModel("groq/llama-3.3-70b-versatile", { GROQ_API_KEY: "k" });
    const vendor = await resolveModel("groq/openai/gpt-oss-120b", { GROQ_API_KEY: "k" });
    expect(bare).toMatchObject({ provider: "groq", model: { modelId: "llama-3.3-70b-versatile" } });
    expect(vendor).toMatchObject({ provider: "groq", model: { modelId: "openai/gpt-oss-120b" } });
    expect(createGroq).toHaveBeenCalledTimes(1);
    expect(createGroq).toHaveBeenCalledWith({ apiKey: "k" });
  });

  it.each([
    ["humain/humain-m3", "HUMAIN_NODE_API_KEY"],
    ["groq/llama-3.3-70b-versatile", "GROQ_API_KEY"],
  ])("rejects %s without its key: missing_env", async (id, key) => {
    const err = await resolveModel(id, { AI_GATEWAY_API_KEY: "g" }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err).toMatchObject({ code: "missing_env", message: `Set ${key} on the server to use ${id}.` });
  });

  it.each([
    ["humain/humain-m3", "HUMAIN_NODE_API_KEY", "@ai-sdk/openai-compatible", "createOpenAICompatible"],
    ["groq/llama-3.3-70b-versatile", "GROQ_API_KEY", "@ai-sdk/groq", "createGroq"],
  ])("rejects %s without its package (missing_package), and retries the import next time", async (id, key, pkg, factory) => {
    vi.doMock(pkg, notFound(pkg));
    const err = await resolveModel(id, { [key]: "k" }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err).toMatchObject({ code: "missing_package", message: `Install ${pkg} on the server to use ${id} (pnpm add ${pkg}).` });
    // the failed load is not cached: once the package is there, the same key works
    vi.doMock(pkg, () => ({ [factory]: () => (modelId: string) => ({ modelId }) }));
    vi.resetModules();
    expect(await resolveModel(id, { [key]: "k" })).toMatchObject({ model: { modelId: parseModelId(id).model } });
  });
});

describe("providerOptionsFor: model-aware reasoning (D4)", () => {
  it.each(["openai/gpt-oss-20b", "openai/gpt-oss-120b"])("groq/%s: an effort, off sent as low, no reasoningFormat", (model) => {
    const id = `groq/${model}`;
    expect(providerOptionsFor("groq", "off", id)).toEqual({ groq: { reasoningEffort: "low" } });
    for (const level of ["low", "medium", "high"] as const) {
      expect(providerOptionsFor("groq", level, id)).toEqual({ groq: { reasoningEffort: level } });
    }
  });

  it.each(["qwen/qwen3.8-27b", "qwen/qwen3-32b"])("groq/%s: an effort including none, always parsed", (model) => {
    const id = `groq/${model}`;
    expect(providerOptionsFor("groq", "off", id)).toEqual({ groq: { reasoningEffort: "none", reasoningFormat: "parsed" } });
    for (const level of ["low", "medium", "high"] as const) {
      expect(providerOptionsFor("groq", level, id)).toEqual({ groq: { reasoningEffort: level, reasoningFormat: "parsed" } });
    }
  });

  it.each(["llama-3.3-70b-versatile", "openai/gpt-oss-safeguard-20b", "openai/gpt-oss-120b-preview", "moonshotai/kimi-k3"])(
    "groq/%s: nothing sent",
    (model) => {
      for (const level of LEVELS) expect(providerOptionsFor("groq", level, `groq/${model}`)).toBeUndefined();
    },
  );

  it("groq without an id, and humain with any id: nothing sent", () => {
    for (const level of LEVELS) {
      expect(providerOptionsFor("groq", level)).toBeUndefined();
      expect(providerOptionsFor("humain", level)).toBeUndefined();
      expect(providerOptionsFor("humain", level, "humain/humain-m3")).toBeUndefined();
      expect(providerOptionsFor("humain", level, "humain/qwen/qwen3-32b")).toBeUndefined();
      expect(providerOptionsFor("humain", level, "humain/openai/gpt-oss-120b")).toBeUndefined();
    }
  });

  // what v0.5.0 sent, per provider and level: the model id never changes it
  const V050: Record<string, (level: ReasoningLevel) => unknown> = {
    anthropic: (l) => ({ effort: l === "off" ? "low" : l, fallbacks: "default" }),
    openai: (l) => ({ reasoningEffort: l === "off" ? "minimal" : l, reasoningSummary: "auto" }),
    google: (l) => ({ thinkingConfig: { thinkingLevel: l === "off" ? "minimal" : l, includeThoughts: true } }),
    deepseek: (l) => (l === "off" || l === "medium" ? undefined : { reasoningEffort: l }),
    xai: (l) => ({ reasoningEffort: l === "off" ? "none" : l, reasoningSummary: "auto" }),
    mistral: (l) => ({ reasoningEffort: l === "off" ? "none" : l }),
    openrouter: (l) => (l === "off" ? undefined : { reasoning: { effort: l } }),
  };

  it.each(Object.keys(V050))("%s: the same options as v0.5.0, with and without an id", (provider) => {
    for (const level of LEVELS) {
      const expected = V050[provider]!(level);
      const wrapped = expected === undefined ? undefined : { [provider]: expected };
      expect(providerOptionsFor(provider, level)).toEqual(wrapped);
      expect(providerOptionsFor(provider, level, `${provider}/some-model`)).toEqual(wrapped);
      expect(providerOptionsFor(provider, level, `${provider}/qwen/qwen3-32b`)).toEqual(wrapped);
    }
  });

  it("the gateway branch is unchanged", () => {
    for (const level of LEVELS) {
      expect(providerOptionsFor("gateway", level, "openai/gpt-5.5")).toEqual({ openai: V050.openai!(level) });
      expect(providerOptionsFor("gateway", level, "anthropic/claude-opus-5.5")).toEqual({ anthropic: V050.anthropic!(level) });
      expect(providerOptionsFor("gateway", level, "acme/zed")).toBeUndefined();
    }
  });
});

describe("maskProviderKeys", () => {
  const GROQ = "gsk_test0123456789abcdef";
  const HUMAIN = "hmn-test-9876543210";

  it("masks a key inside a sentence", () => {
    expect(maskProviderKeys(`Invalid API key ${GROQ} provided.`, { GROQ_API_KEY: GROQ })).toBe("Invalid API key [REDACTED] provided.");
  });

  it("masks two different keys, and a key that appears twice", () => {
    const env = { GROQ_API_KEY: GROQ, HUMAIN_NODE_API_KEY: HUMAIN };
    expect(maskProviderKeys(`${GROQ} and ${HUMAIN}`, env)).toBe("[REDACTED] and [REDACTED]");
    expect(maskProviderKeys(`${GROQ}, again ${GROQ}`, env)).toBe("[REDACTED], again [REDACTED]");
  });

  it("masks every provider's key and the gateway's, not only the two new hosts", () => {
    const env = { OPENAI_API_KEY: "sk-openai-12345678", AI_GATEWAY_API_KEY: "gateway-12345678", VERCEL_OIDC_TOKEN: "oidc-token-12345678" };
    expect(maskProviderKeys("sk-openai-12345678 gateway-12345678 oidc-token-12345678", env)).toBe("[REDACTED] [REDACTED] [REDACTED]");
  });

  it("leaves a short value alone, and ignores unset and empty variables", () => {
    expect(maskProviderKeys("key abc1234 here", { GROQ_API_KEY: "abc1234" })).toBe("key abc1234 here");
    expect(maskProviderKeys("nothing to hide", { GROQ_API_KEY: undefined, HUMAIN_NODE_API_KEY: "" })).toBe("nothing to hide");
    expect(maskProviderKeys(`not a key: ${GROQ}`, { SOME_OTHER_VAR: GROQ })).toBe(`not a key: ${GROQ}`);
  });
});

// ---------- model id guidance (D12 to D15) ----------

describe("parseModelId: one naming rule", () => {
  it("reads the prefix case-insensitively", () => {
    expect(parseModelId("Groq/openai/gpt-oss-120b")).toEqual({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      id: "groq/openai/gpt-oss-120b",
    });
    expect(parseModelId("HUMAIN/humain-m3")).toMatchObject({ provider: "humain", model: "humain-m3" });
    expect(parseModelId("OpenAI/gpt-5.5")).toMatchObject({ provider: "openai", model: "gpt-5.5" });
    expect(parseModelId("Acme/Zed-1")).toEqual({ provider: "gateway", model: "acme/Zed-1", id: "acme/Zed-1" });
  });

  it("trims surrounding whitespace", () => {
    expect(parseModelId(" Groq/openai/gpt-oss-120b ")).toEqual({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      id: "groq/openai/gpt-oss-120b",
    });
    expect(parseModelId("\tclaude-opus-5-5\n")).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(() => parseModelId(" groq/ ")).toThrow(/no model/);
  });

  it("leaves the model part byte for byte", () => {
    expect(parseModelId("groq/Meta-Llama/Llama-4.Scout_17B").model).toBe("Meta-Llama/Llama-4.Scout_17B");
    expect(parseModelId("humain/Vendor/Model.X/v2").model).toBe("Vendor/Model.X/v2");
  });
});

describe("modelAvailability: hints (D14)", () => {
  it.each([
    ["humian/humain-m3", 'Unknown provider "humian". Did you mean "humain"? (humain/humain-m3)'],
    ["gorq/llama-3.3-70b-versatile", 'Unknown provider "gorq". Did you mean "groq"? (groq/llama-3.3-70b-versatile)'],
    ["opena/gpt-5.5", 'Unknown provider "opena". Did you mean "openai"? (openai/gpt-5.5)'],
    ["grok/grok-4", 'Unknown provider "grok". Did you mean "groq" (Groq) or "xai" (Grok models)?'],
    ["claude/opus-5-5", 'Unknown provider "claude". Did you mean "anthropic"?'],
    ["gpt/5.5", 'Unknown provider "gpt". Did you mean "openai"?'],
    ["gemini/3-pro", 'Unknown provider "gemini". Did you mean "google"?'],
    ["llama/3.3-70b", 'Unknown provider "llama". Did you mean "groq"?'],
    ["humain-m3", "A bare id is read as an Anthropic model; write `<provider>/<model>` for another provider."],
  ])("%s", (id, hint) => {
    const off = modelAvailability(id, {});
    expect(off.enabled).toBe(false);
    expect(off.hint).toContain(hint);
    expect(off.message).toContain(hint);
  });

  it("gives no hint for a distant prefix, a real gateway vendor, a provider or a Claude id", () => {
    for (const id of ["meta/llama-4", "acme/zed-1", "zai/glm-5", "groq/llama-3.3-70b-versatile", "claude-opus-5-5", "x/y"]) {
      expect(modelAvailability(id, {}).hint).toBe("");
    }
    expect(modelAvailability("meta/llama-4", {}).message).toBe(
      "Set AI_GATEWAY_API_KEY on the server to use meta/llama-4 through the AI Gateway, or pick a provider: anthropic, openai, google, deepseek, xai, mistral, openrouter, humain, groq.",
    );
  });

  it("keeps the hint out of message when a gateway key enables the id", () => {
    const on = modelAvailability("humian/humain-m3", { AI_GATEWAY_API_KEY: "g" });
    expect(on).toMatchObject({ enabled: true, provider: "gateway", viaGateway: true, message: "" });
    expect(on.hint).toContain('Did you mean "humain"?');
  });

  it("reads a mixed-case prefix as the provider", () => {
    expect(modelAvailability(" GROQ/llama-3.3-70b-versatile ", { GROQ_API_KEY: "k" })).toMatchObject({
      enabled: true,
      provider: "groq",
      hint: "",
    });
  });
});

/** A stubbed `fetch` answering each URL from `routes`; records every call. */
function stubFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const route = routes[url];
    if (!route) throw new Error(`unexpected fetch ${url}`);
    void init;
    return route();
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const GROQ_MODELS = "https://api.groq.com/openai/v1/models";
const HUMAIN_MODELS = "https://api.node.humain.com/v1/models";
const list = (data: unknown[]) => () => Response.json({ object: "list", data });
const groqList = list([
  { id: "llama-3.3-70b-versatile", object: "model", max_completion_tokens: 32768 },
  { id: "llama-3.1-8b-instant", object: "model" },
  { id: "openai/gpt-oss-120b", object: "model" },
  { id: "openai/gpt-oss-20b", object: "model" },
  { id: "qwen/qwen3.8-27b", object: "model" },
]);
const node = (over: Record<string, unknown> = {}) => ({
  api_interface: "chat_completions",
  supported_formats: ["chat_completions"],
  supports_streaming: true,
  supports_function_calling: true,
  max_context_tokens: 128000,
  max_output_tokens: 16384,
  ...over,
});

describe("listModels", () => {
  it("lists Groq's ids with the prefix, the key only in the Authorization header of Groq's own URL", async () => {
    const fetch = stubFetch({ [GROQ_MODELS]: groqList });
    const KEY = "gsk_list0123456789";
    expect(await listModels("groq", { GROQ_API_KEY: KEY, HUMAIN_NODE_API_KEY: "other-key-123" })).toEqual([
      "groq/llama-3.3-70b-versatile",
      "groq/llama-3.1-8b-instant",
      "groq/openai/gpt-oss-120b",
      "groq/openai/gpt-oss-20b",
      "groq/qwen/qwen3.8-27b",
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(GROQ_MODELS);
    expect(init?.headers).toEqual({ authorization: `Bearer ${KEY}` });
    expect(JSON.stringify({ url, body: init?.body })).not.toContain(KEY);
  });

  it("lists HUMAIN Node's ids for the key, skipping malformed entries", async () => {
    stubFetch({
      [HUMAIN_MODELS]: list([{ id: "humain-m3", node: node() }, { id: "vendor/model-x" }, { id: 42 }, null, "humain-x", { name: "no id" }]),
    });
    expect(await listModels("HUMAIN", { HUMAIN_NODE_API_KEY: "hk_0123456789" })).toEqual(["humain/humain-m3", "humain/vendor/model-x"]);
  });

  it("rejects with a readable error for an unknown provider, a provider without a list, a missing key or a failed fetch", async () => {
    await expect(listModels("humian", {})).rejects.toThrow(/Unknown provider "humian"/);
    await expect(listModels("openai", { OPENAI_API_KEY: "k" })).rejects.toThrow(/not read in this release/);
    await expect(listModels("groq", {})).rejects.toThrow(/Set GROQ_API_KEY/);
    stubFetch({ [GROQ_MODELS]: () => new Response("nope", { status: 401 }) });
    await expect(listModels("groq", { GROQ_API_KEY: "k" })).rejects.toThrow(/answered 401/);
  });
});

describe("checkModel", () => {
  const groq = { GROQ_API_KEY: "gsk_check0123456789" };

  it("is ok for a listed id, with no suggestions", async () => {
    stubFetch({ [GROQ_MODELS]: groqList });
    expect(await checkModel("groq/openai/gpt-oss-120b", groq)).toMatchObject({ status: "ok", suggestions: [], problems: [] });
    expect(await checkModel(" Groq/llama-3.3-70b-versatile ", groq)).toMatchObject({ status: "ok" });
  });

  it.each([
    ["case and punctuation", "groq/Llama_3.3-70B-Versatile", "groq/llama-3.3-70b-versatile"],
    ["the vendor segment left out", "groq/gpt-oss-120b", "groq/openai/gpt-oss-120b"],
    ["a prefix of a listed id", "groq/llama-3.3-70b", "groq/llama-3.3-70b-versatile"],
    ["edit distance", "groq/llama-3.1-8b-instnt", "groq/llama-3.1-8b-instant"],
  ])("suggests by %s", async (_, id, first) => {
    stubFetch({ [GROQ_MODELS]: groqList });
    const check = await checkModel(id, groq);
    expect(check.status).toBe("unknown");
    expect(check.suggestions[0]).toBe(first);
  });

  it("ranks in order, at most three", async () => {
    // listed in reverse rank order, so only the ranking can put them right
    const ranked = [
      { id: "zeta-1c" }, // edit distance 1
      { id: "vendor/zeta-1b-chat" }, // starts with the name (after the vendor segment)
      { id: "vendor/zeta-1b" }, // the vendor segment left out
      { id: "Zeta_1B" }, // case and punctuation
    ];
    stubFetch({ [GROQ_MODELS]: list(ranked) });
    expect((await checkModel("groq/zeta-1b", groq)).suggestions).toEqual([
      "groq/Zeta_1B",
      "groq/vendor/zeta-1b",
      "groq/vendor/zeta-1b-chat",
    ]);
    _resetModelCache();
    stubFetch({ [GROQ_MODELS]: list(ranked.slice(0, 3)) });
    expect((await checkModel("groq/zeta-1b", groq)).suggestions).toEqual([
      "groq/vendor/zeta-1b",
      "groq/vendor/zeta-1b-chat",
      "groq/zeta-1c",
    ]);
  });

  it("suggests nothing when nothing is close, and still lists the models", async () => {
    stubFetch({ [GROQ_MODELS]: groqList });
    const check = await checkModel("groq/mixtral-8x7b-32768", groq);
    expect(check).toMatchObject({ status: "unknown", suggestions: [], problems: [] });
    expect(check.models).toHaveLength(5);
  });

  it("names each HUMAIN capability problem, one sentence each, and stays ok", async () => {
    stubFetch({
      [HUMAIN_MODELS]: list([
        { id: "no-tools", node: node({ supports_function_calling: false }) },
        { id: "no-stream", node: node({ supports_streaming: false }) },
        { id: "responses-only", node: node({ supported_formats: ["responses"], api_interface: "responses" }) },
        { id: "short", node: node({ max_output_tokens: 4096 }) },
        { id: "fine", node: node() },
        { id: "odd", node: { supports_function_calling: "yes", max_output_tokens: "lots", supported_formats: [1] } },
      ]),
    });
    const env = { HUMAIN_NODE_API_KEY: "hk_0123456789" };
    const at = (id: string) => checkModel(`humain/${id}`, env, { maxOutputTokens: 8192 });
    expect(await at("no-tools")).toMatchObject({
      status: "ok",
      problems: [expect.stringMatching(/^humain\/no-tools does not support tool calling.*pick another model\.$/)],
    });
    // a note, not a fix to make: the chat simulates streaming for it (D16)
    expect(await at("no-stream")).toEqual({
      status: "ok",
      suggestions: [],
      problems: ["humain/no-stream does not stream; the chat simulates streaming, so its text arrives in one piece."],
      models: expect.any(Array),
    });
    expect((await at("responses-only")).problems).toEqual([
      "humain/responses-only is not served over Chat Completions, the only API this release reaches HUMAIN through: pick another model.",
    ]);
    expect((await at("short")).problems).toEqual([expect.stringContaining("caps output at 4096 tokens, below the configured 8192")]);
    expect((await at("short")).problems[0]).toContain("WEB_AGENTS_MAX_OUTPUT_TOKENS");
    expect((await checkModel("humain/short", env)).problems).toEqual([]); // no configured cap: not checked
    expect((await at("fine")).problems).toEqual([]);
    expect((await at("odd")).problems).toEqual([]); // fields shaped differently: used for the id only
  });

  it.each([
    ["401", () => new Response("unauthorized", { status: 401 })],
    ["500", () => new Response("oops", { status: 500 })],
    ["a non-list body", () => Response.json({ error: "x" })],
    ["a thrown fetch", () => Promise.reject(new TypeError("fetch failed"))],
  ])("is unverified on %s, and never throws", async (_, route) => {
    stubFetch({ [GROQ_MODELS]: route as () => Promise<Response> });
    expect(await checkModel("groq/llama-3.3-70b", groq)).toEqual({ status: "unverified", suggestions: [], problems: [], models: [] });
  });

  it("is unverified on a timeout, aborting the fetch", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>(() => {}); // never answers
      }),
    );
    expect((await checkModel("groq/llama-3.3-70b", groq, { timeoutMs: 20 })).status).toBe("unverified");
    expect(signal?.aborted).toBe(true);
  });

  it("is unverified without a key, without a list, or for an id that doesn't parse, with no fetch", async () => {
    const fetch = stubFetch({});
    expect((await checkModel("groq/llama-3.3-70b", {})).status).toBe("unverified");
    expect((await checkModel("openai/gpt-5.5", { OPENAI_API_KEY: "k" })).status).toBe("unverified");
    expect((await checkModel("acme/zed-1", { AI_GATEWAY_API_KEY: "g" })).status).toBe("unverified");
    expect((await checkModel("groq/", groq)).status).toBe("unverified");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fetches once for two checks within the cache lifetime; a different key fetches again; a failure is not kept", async () => {
    const fetch = stubFetch({ [GROQ_MODELS]: groqList });
    await Promise.all([checkModel("groq/a", groq), checkModel("groq/b", groq)]);
    await checkModel("groq/c", groq);
    expect(fetch).toHaveBeenCalledTimes(1);
    await checkModel("groq/a", { GROQ_API_KEY: "gsk_other0123456789" });
    expect(fetch).toHaveBeenCalledTimes(2);

    _resetModelCache();
    let fail = true;
    const flaky = stubFetch({ [GROQ_MODELS]: () => (fail ? new Response("", { status: 503 }) : groqList()) });
    expect((await checkModel("groq/a", groq)).status).toBe("unverified");
    fail = false;
    expect((await checkModel("groq/a", groq)).status).toBe("unknown");
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it("refetches after ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const fetch = stubFetch({ [GROQ_MODELS]: groqList });
      await checkModel("groq/a", groq);
      vi.setSystemTime(Date.now() + 9 * 60 * 1000);
      await checkModel("groq/a", groq);
      expect(fetch).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 2 * 60 * 1000);
      await checkModel("groq/a", groq);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("resolveModel: simulated streaming (D16)", () => {
  const HUMAIN = { HUMAIN_NODE_API_KEY: "hk_stream0123456789" };
  const GROQ = { GROQ_API_KEY: "gsk_stream0123456789" };
  const generated = {
    content: [
      { type: "reasoning" as const, text: "The cart tool answers this." },
      { type: "text" as const, text: "Checking your cart." },
      { type: "tool-call" as const, toolCallId: "call-1", toolName: "get_cart", input: "{}" },
    ],
    finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
    usage: {
      inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 5, text: 5, reasoning: 0 },
    },
    warnings: [],
  };
  const apiError = (statusCode: number, message: string, responseBody?: string) =>
    new APICallError({ message, url: "https://api.node.humain.com/v1/chat/completions", requestBodyValues: {}, statusCode, responseBody });
  /** A HUMAIN model whose streamed call answers with `streamError` (or streams nothing when undefined). */
  type MockOptions = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>;
  const humainModel = (streamError?: unknown, doGenerate: MockOptions["doGenerate"] = generated) => {
    const model = new MockLanguageModelV4({
      provider: "humain.chat",
      modelId: "humain-m3-preview",
      doGenerate,
      doStream: async () => {
        throw streamError;
      },
    });
    vi.spyOn(model, "doGenerate");
    vi.spyOn(model, "doStream");
    vi.doMock("@ai-sdk/openai-compatible", () => ({ createOpenAICompatible: () => () => model }));
    return model;
  };
  /** Every part `streamText` yields for one step over `model`, with a `get_cart` tool the model may call. */
  const run = async (model: LanguageModel) => {
    const result = streamText({
      model,
      prompt: "What is in my cart?",
      tools: { get_cart: tool({ inputSchema: jsonSchema({ type: "object", properties: {} }) }) },
      maxRetries: 0,
    });
    const parts: { type: string; [key: string]: unknown }[] = [];
    for await (const part of result.fullStream) parts.push(part as (typeof parts)[number]);
    return parts;
  };
  const summary = (parts: { type: string; [key: string]: unknown }[]) => ({
    reasoning: parts.filter((p) => p.type === "reasoning-delta").map((p) => p.text),
    text: parts.filter((p) => p.type === "text-delta").map((p) => p.text),
    calls: parts.filter((p) => p.type === "tool-call").map((p) => p.toolName),
    errors: parts.filter((p) => p.type === "error").map((p) => p.error),
  });
  const expected = { reasoning: ["The cart tool answers this."], text: ["Checking your cart."], calls: ["get_cart"], errors: [] };

  it("wraps a model the cached catalog lists with streaming: false, from the cache only", async () => {
    const fetch = stubFetch({ [HUMAIN_MODELS]: list([{ id: "humain-m3-preview", node: node({ supports_streaming: false }) }]) });
    await checkModel("humain/humain-m3-preview", HUMAIN);
    expect(fetch).toHaveBeenCalledTimes(1);
    const model = humainModel(new Error("doStream must not be called"));
    const resolved = await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(fetch).toHaveBeenCalledTimes(1); // resolveModel reads the cache, never the network
    expect(resolved.model).not.toBe(model);
    expect(resolved.model).toMatchObject({ provider: "humain.chat", modelId: "humain-m3-preview" });
    expect(summary(await run(resolved.model))).toEqual(expected);
    expect(model.doStream).not.toHaveBeenCalled();
    expect(model.doGenerate).toHaveBeenCalledTimes(1);
  });

  it("never fetches or waits for the catalog itself", async () => {
    const fetch = stubFetch({});
    humainModel();
    await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["non_stream_required in the body only", apiError(400, "Bad Request", '{"code":"non_stream_required","message":"x"}')],
    ["non_stream_required in the message only", apiError(400, "non_stream_required")],
    ["Streaming is not supported", apiError(400, "Streaming is not supported")],
  ])("falls back once on a 400 with %s, then simulates that model from the start", async (_, refusal) => {
    const inner = humainModel(refusal);
    const { model } = await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(model).toMatchObject({ provider: "humain.chat", modelId: "humain-m3-preview" });
    expect(summary(await run(model))).toEqual(expected);
    expect(inner.doStream).toHaveBeenCalledTimes(1);
    expect(inner.doGenerate).toHaveBeenCalledTimes(1);

    // the next request's model: simulated from the start, no streamed attempt
    const again = await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(summary(await run(again.model))).toEqual(expected);
    expect(inner.doStream).toHaveBeenCalledTimes(1);
    expect(inner.doGenerate).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a 400 with other text", apiError(400, "Invalid request: messages is required")],
    ["a 401", apiError(401, "Streaming is not supported")],
    ["a 500", apiError(500, "non_stream_required")],
    ["a plain error", new Error("Streaming is not supported")],
  ])("rethrows %s unchanged and never calls doGenerate", async (_, failure) => {
    const model = humainModel(failure);
    const resolved = await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(summary(await run(resolved.model)).errors).toEqual([failure]);
    expect(model.doGenerate).not.toHaveBeenCalled();
  });

  it("does not retry a failing doGenerate after the fallback", async () => {
    const failure = apiError(400, "Invalid tool schema");
    const model = humainModel(apiError(400, "Streaming is not supported"), async () => {
      throw failure;
    });
    const resolved = await resolveModel("humain/humain-m3-preview", HUMAIN);
    expect(summary(await run(resolved.model)).errors).toEqual([failure]);
    expect(model.doStream).toHaveBeenCalledTimes(1);
    expect(model.doGenerate).toHaveBeenCalledTimes(1);
  });

  it("streams a groq/ model as before, and leaves an openai/ model unwrapped", async () => {
    const streaming = new MockLanguageModelV4({
      provider: "groq.chat",
      modelId: "llama-3.3-70b-versatile",
      doStream: {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "text-start", id: "t" });
            controller.enqueue({ type: "text-delta", id: "t", delta: "Hel" });
            controller.enqueue({ type: "text-delta", id: "t", delta: "lo" });
            controller.enqueue({ type: "text-end", id: "t" });
            controller.enqueue({ type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: generated.usage });
            controller.close();
          },
        }),
      },
    });
    vi.spyOn(streaming, "doGenerate");
    vi.doMock("@ai-sdk/groq", () => ({ createGroq: () => () => streaming }));
    const groq = await resolveModel("groq/llama-3.3-70b-versatile", GROQ);
    expect(groq.model).toMatchObject({ provider: "groq.chat", modelId: "llama-3.3-70b-versatile" });
    expect(summary(await run(groq.model)).text).toEqual(["Hel", "lo"]);
    expect(streaming.doGenerate).not.toHaveBeenCalled();

    const openai = new MockLanguageModelV4({ provider: "openai.responses", modelId: "gpt-5.5" });
    vi.doMock("@ai-sdk/openai", () => ({ createOpenAI: () => () => openai }));
    expect((await resolveModel("openai/gpt-5.5", { OPENAI_API_KEY: "k" })).model).toBe(openai);
  });
});

// ---------- transcription, speech and realtime models (R-MODEL-18 to R-MODEL-21) ----------

describe("voice models: ids", () => {
  it("lists, per kind, the providers that offer it", () => {
    expect(providersFor("transcription")).toEqual(["openai", "google", "xai", "mistral", "groq", "elevenlabs", "deepgram"]);
    expect(providersFor("speech")).toEqual(["openai", "google", "mistral", "elevenlabs", "deepgram"]);
    // xAI's credential cannot carry the server's instructions yet (realtimeNotReady): listed as not offering realtime
    expect(providersFor("realtime")).toEqual(["openai", "google"]);
  });

  it("keeps an xai/ realtime id parseable but not enabled, naming why, with or without a key", () => {
    expect(parseVoiceModelId("xai/grok-voice", "realtime").id).toBe("xai/grok-voice");
    const off = voiceModelAvailability("xai/grok-voice", "realtime", { XAI_API_KEY: "xai-key" });
    expect(off.enabled).toBe(false);
    expect(off.message).toMatch(/xAI realtime is not supported yet.*openai or google/s);
    expect(off.message).not.toContain("xai-key");
  });

  it("sends the model part unchanged and lower-cases only the prefix", () => {
    expect(parseVoiceModelId(" ElevenLabs/scribe_v2 ", "transcription")).toEqual({
      provider: "elevenlabs",
      model: "scribe_v2",
      id: "elevenlabs/scribe_v2",
    });
    expect(parseVoiceModelId("groq/whisper-large-v3-turbo", "transcription").model).toBe("whisper-large-v3-turbo");
  });

  it("refuses a provider without that kind of model, naming those that have one", () => {
    const err = (() => {
      try {
        parseVoiceModelId("anthropic/claude-sonnet-5-5", "transcription");
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err).toMatchObject({ code: "unsupported_kind" });
    expect((err as Error).message).toMatch(/Claude \(anthropic\) has no transcription model/);
    expect((err as Error).message).toMatch(/openai, google, xai, mistral, groq, elevenlabs, deepgram/);
    expect(() => parseVoiceModelId("mistral/voxtral-mini-latest", "realtime")).toThrow(/Mistral \(mistral\) has no realtime/);
    expect(() => parseVoiceModelId("groq/playai-tts", "speech")).toThrow(/Groq \(groq\) has no speech model/);
  });

  it("names the closest provider for a mistyped prefix, as for chat ids", () => {
    expect(() => parseVoiceModelId("elevnlabs/scribe_v2", "transcription")).toThrow(
      /Unknown provider "elevnlabs".*Did you mean "elevenlabs"\? \(elevenlabs\/scribe_v2\)/,
    );
    expect(() => parseVoiceModelId("scribe_v2", "transcription")).toThrow(/names no provider.*<provider>\/<model>/);
  });
});

describe("voice models: availability and resolution", () => {
  it("names the missing key, and only that key (no gateway fallback)", () => {
    const off = voiceModelAvailability("deepgram/nova-3", "transcription", { AI_GATEWAY_API_KEY: "g" });
    expect(off).toMatchObject({ enabled: false, provider: "deepgram", missingEnv: ["DEEPGRAM_API_KEY"], viaGateway: false });
    expect(off.message).toBe("Set DEEPGRAM_API_KEY on the server to use deepgram/nova-3 as a transcription model.");
    expect(voiceModelAvailability("deepgram/nova-3", "transcription", { DEEPGRAM_API_KEY: "d" }).enabled).toBe(true);
  });

  it("transcribes with the provider's own package and key, loaded once per key", async () => {
    const transcription = vi.fn((id: string) => ({ modelId: id, provider: "elevenlabs.transcription", specificationVersion: "v4" }));
    const createElevenLabs = vi.fn((_: { apiKey: string }) => ({ transcription }));
    vi.doMock("@ai-sdk/elevenlabs", () => ({ createElevenLabs }));
    const a = await resolveTranscriptionModel("elevenlabs/scribe_v2", { ELEVENLABS_API_KEY: "e" });
    const b = await resolveTranscriptionModel("elevenlabs/scribe_v1", { ELEVENLABS_API_KEY: "e" });
    expect(a).toMatchObject({ provider: "elevenlabs", model: { modelId: "scribe_v2" } });
    expect(b.model).toMatchObject({ modelId: "scribe_v1" });
    expect(createElevenLabs).toHaveBeenCalledTimes(1);
    expect(createElevenLabs).toHaveBeenCalledWith({ apiKey: "e" });
  });

  it("speaks with the provider's speech model", async () => {
    const speech = vi.fn((id: string) => ({ modelId: id, provider: "openai.speech", specificationVersion: "v4" }));
    vi.doMock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ speech }) }));
    const r = await resolveSpeechModel("openai/gpt-4o-mini-tts", { OPENAI_API_KEY: "k" });
    expect(r).toMatchObject({ provider: "openai", model: { modelId: "gpt-4o-mini-tts" } });
  });

  it("hands back the realtime factory and the provider-side model, never the key", async () => {
    const getToken = vi.fn(async ({ model }: { model: string }) => ({ token: "ek_short", url: `wss://x/${model}`, expiresAt: 1 }));
    const experimental_realtime = Object.assign((id: string) => ({ modelId: id }), { getToken });
    vi.doMock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ experimental_realtime }) }));
    const { realtime, model, provider } = await resolveRealtimeModel("openai/gpt-realtime", { OPENAI_API_KEY: "sk-secret-key-123" });
    expect({ model, provider }).toEqual({ model: "gpt-realtime", provider: "openai" });
    const token = await realtime.getToken({ model });
    expect(JSON.stringify(token)).not.toContain("sk-secret-key-123");
  });

  it("rejects with the key or the package named, for the server log", async () => {
    await expect(resolveTranscriptionModel("deepgram/nova-3", {})).rejects.toMatchObject({
      code: "missing_env",
      message: /DEEPGRAM_API_KEY/,
    });
    vi.doMock("@ai-sdk/deepgram", () => {
      throw Object.assign(new Error("Cannot find package '@ai-sdk/deepgram'"), { code: "ERR_MODULE_NOT_FOUND" });
    });
    const err = await resolveTranscriptionModel("deepgram/nova-3", { DEEPGRAM_API_KEY: "d" }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err).toMatchObject({ code: "missing_package", message: /Install @ai-sdk\/deepgram on the server/ });
  });

  it("masks the speech providers' keys too", () => {
    const key = "el_0123456789abcdef";
    expect(maskProviderKeys(`bad key ${key}`, { ELEVENLABS_API_KEY: key })).toBe("bad key [REDACTED]");
  });
});

describe("voice models leave chat ids as they were (R-MODEL-21)", () => {
  it("a speech-only prefix is still a gateway id for chat, and the provider lists are unchanged", () => {
    expect(parseModelId("elevenlabs/some-model")).toEqual({
      provider: "gateway",
      model: "elevenlabs/some-model",
      id: "elevenlabs/some-model",
    });
    expect(PROVIDERS.elevenlabs!.load).toBeUndefined();
    expect(modelAvailability("meta/llama-4", {}).message).toMatch(
      /pick a provider: anthropic, openai, google, deepseek, xai, mistral, openrouter, humain, groq\.$/,
    );
  });
});
