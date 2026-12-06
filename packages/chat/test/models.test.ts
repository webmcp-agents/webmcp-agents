import { afterEach, describe, expect, it, vi } from "vitest";
import {
  _resetModelCache,
  displayName,
  maskProviderKeys,
  modelAvailability,
  ModelUnavailableError,
  parseModelId,
  providerOptionsFor,
  type ReasoningLevel,
  resolveModel,
} from "../src/server/models";

afterEach(() => {
  vi.doUnmock("@ai-sdk/openai");
  vi.doUnmock("@openrouter/ai-sdk-provider");
  vi.doUnmock("@ai-sdk/openai-compatible");
  vi.doUnmock("@ai-sdk/groq");
  vi.resetModules();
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
    expect(modelAvailability(id, { [key]: "k" })).toEqual({ enabled: true, provider, missingEnv: [], message: "", viaGateway: false });
  });

  it.each(cases)("%s without its key names only that key", (id, provider, key) => {
    const off = modelAvailability(id, {});
    expect(off).toEqual({
      enabled: false,
      provider,
      missingEnv: [key],
      message: `Set ${key} on the server to use ${id}.`,
      viaGateway: false,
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
