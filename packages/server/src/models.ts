/**
 * Any frontier model from one string: `"<provider>/<model>"`, e.g. `anthropic/claude-opus-5-5`, `openai/gpt-5.5`,
 * `deepseek/deepseek-v4`, `openrouter/anthropic/claude-opus-5.5`, `groq/openai/gpt-oss-120b`, `humain/humain-m3`.
 * The provider's own AI SDK package is used when its key is set (the package is an optional peer, loaded only then);
 * otherwise the AI Gateway built into `ai` takes any `a/b` id with `AI_GATEWAY_API_KEY`, except the ids of hosted
 * catalogs (`openrouter/`, `groq/`, `humain/`: `gateway: false`). A bare `claude-…` id still means Anthropic.
 *
 * Gateway ids use dots (`anthropic/claude-opus-5.5`), provider SDK ids use dashes (`claude-opus-5-5`): an id is never
 * rerouted from one catalog to the other behind the user's back. Everything after the prefix goes to the provider
 * unchanged, slashes included (`groq/openai/gpt-oss-120b` sends `openai/gpt-oss-120b` to Groq).
 */
import {
  APICallError,
  createGateway,
  type Experimental_RealtimeFactory,
  type JSONValue,
  type LanguageModel,
  type LanguageModelMiddleware,
  type SpeechModel,
  simulateStreamingMiddleware,
  type ToolLoopAgentSettings,
  type TranscriptionModel,
  wrapLanguageModel,
} from "ai";
import type { ModelId } from "@webmcp-agents/core/agent";
import type { RealtimeModelId, SpeechModelId, TranscriptionModelId } from "@webmcp-agents/core/internal";
import { displayName } from "@webmcp-agents/core/internal";

export { displayName };

/** How hard the model thinks per step, in provider-neutral terms. */
export type ReasoningLevel = "off" | "low" | "medium" | "high";

type Env = Record<string, string | undefined>;
/** `providerOptions` as the AI SDK takes them: `{ [provider]: { … } }`. */
export type ProviderOptions = NonNullable<ToolLoopAgentSettings["providerOptions"]>;

/** A provider the resolver knows: its npm package, its env var, and how its reasoning option is spelled. */
export interface ProviderSpec {
  id: string;
  /** The optional peer package that implements it. */
  pkg: string;
  envKey: string;
  label: string;
  /**
   * Whether a slash id with this prefix may fall back to the Vercel AI Gateway when the provider's own key is missing.
   * Default `true`. Hosted catalogs (`openrouter`, `groq`, `humain`) set `false`: their ids name models in their own
   * catalog, which the gateway's catalog does not share, so a gateway key never enables them.
   */
  gateway?: boolean;
  /**
   * Load the package and build a `(modelId) => LanguageModel` factory with the key. Absent: the provider has no chat
   * model (a speech-only provider such as `elevenlabs` or `deepgram`), and a chat id with its prefix is read as before:
   * an AI Gateway id.
   */
  load?(apiKey: string): Promise<(modelId: string) => LanguageModel>;
  /**
   * Load the package and build a `(modelId) => TranscriptionModel` factory with the key (the transcription route
   * passes the model to `transcribe`). Absent: the provider has no transcription model, and an id naming it is refused
   * when the handler is created.
   */
  transcription?(apiKey: string): Promise<(modelId: string) => ProviderTranscriptionModel>;
  /**
   * Load the package and build a `(modelId) => SpeechModel` factory with the key (the speech route passes the model
   * to `generateSpeech`). Absent: the provider has no speech model.
   */
  speech?(apiKey: string): Promise<(modelId: string) => ProviderSpeechModel>;
  /**
   * Load the package and return its realtime factory with the key: `getToken({ model, sessionConfig,
   * expiresAfterSeconds })` mints the short-lived credential the agent server gives the browser. Absent: the
   * provider cannot mint a browser credential for a realtime session (Mistral's sessions are server-owned).
   */
  realtime?(apiKey: string): Promise<Experimental_RealtimeFactory>;
  /**
   * The `providerOptions` entry for a reasoning level (undefined: send nothing). `model` is the provider-side id
   * (`openai/gpt-oss-120b` for `groq/openai/gpt-oss-120b`), undefined when the caller has no id: a host serving many
   * model families accepts different values per model, and a value a model rejects would fail every turn, so a spec
   * that cannot tell returns undefined and the provider's default applies. A spec that ignores it is still valid.
   */
  reasoning(level: ReasoningLevel, model?: string): Record<string, JSONValue> | undefined;
  /**
   * The provider's model list for this key (its own ids, without the prefix), for `listModels` and `checkModel`.
   * Optional: without it a provider's ids are reported as unverified. Rejects when the list can't be read.
   */
  models?(apiKey: string, signal: AbortSignal): Promise<ModelCatalogEntry[]>;
}

/** A transcription model as a provider package builds it (`transcribe`'s `model`, never a gateway string). */
export type ProviderTranscriptionModel = Exclude<TranscriptionModel, string>;
/** A speech model as a provider package builds it (`generateSpeech`'s `model`, never a gateway string). */
export type ProviderSpeechModel = Exclude<SpeechModel, string>;
/** A chat model as a provider package builds it (`openai("gpt-5.5")`, never a gateway string). */
export type ProviderLanguageModel = Exclude<LanguageModel, string>;

/*
 * The three `model` options take an id or a model built by a provider package. Written as `Id | <the AI SDK's type>`,
 * an editor stops suggesting the ids: with the SDK's model types in the union, TypeScript offers no string
 * completions. The interfaces below describe the same models in this package's own words (every AI SDK model fits,
 * whatever its version), and the suggestions stay.
 */

/** A chat model instance from a provider package, as `createWebMCPAgentServer({ model })` takes it. */
export interface LanguageModelInstance {
  readonly specificationVersion: ProviderLanguageModel["specificationVersion"];
  /** The provider's name, for logs and telemetry (`"openai.chat"`). */
  readonly provider: string;
  /** The provider's own model id (`"gpt-5.5"`). */
  readonly modelId: string;
  doGenerate: ProviderLanguageModel["doGenerate"];
  doStream: ProviderLanguageModel["doStream"];
}

/** A speech model instance from a provider package, as `voice.speech` takes it. */
export interface SpeechModelInstance {
  readonly specificationVersion: ProviderSpeechModel["specificationVersion"];
  /** The provider's name, for logs and telemetry. */
  readonly provider: string;
  /** The provider's own model id (`"gpt-4o-mini-tts"`). */
  readonly modelId: string;
  doGenerate: ProviderSpeechModel["doGenerate"];
}

/** A transcription model instance from a provider package, as `voice.transcription` takes it. */
export interface TranscriptionModelInstance {
  readonly specificationVersion: ProviderTranscriptionModel["specificationVersion"];
  /** The provider's name, for logs and telemetry. */
  readonly provider: string;
  /** The provider's own model id (`"whisper-1"`). */
  readonly modelId: string;
  doGenerate: ProviderTranscriptionModel["doGenerate"];
}

/** Providers whose model list `listModels` can read; any other string is accepted and answers with an error. */
export type CatalogProviderId = "groq" | "humain" | (string & {});

/** One model in a provider's list: its id, plus what the provider says it can do (undefined: not reported). */
export interface ModelCatalogEntry {
  /** The provider's own id (`openai/gpt-oss-120b`), without our prefix. */
  id: string;
  /** Takes tool (function) calls. */
  tools?: boolean;
  /** Streams its answer. */
  streaming?: boolean;
  /** Served over Chat Completions, the API the chat reaches the host through. */
  chat?: boolean;
  /** Its output token cap. */
  maxOutputTokens?: number;
}

/** Groq's GPT-OSS models: no `none` effort and no `reasoning_format`, so neither is ever sent. */
const GROQ_GPT_OSS = new Set(["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);

/**
 * Groq's reasoning option, per model (design D4). GPT-OSS (exact ids) takes an effort, with `off` sent as `low` (it has
 * no `none`). Qwen (`qwen/…`) takes an effort including `none`, plus `reasoningFormat: "parsed"` so thinking arrives as
 * reasoning parts, never as `<think>` text (and `raw` is refused once tools are sent). Every other model, and a call
 * without a model, gets nothing: the provider's default applies and nothing can be rejected.
 */
function groqReasoning(level: ReasoningLevel, model?: string): Record<string, JSONValue> | undefined {
  if (!model) return undefined;
  if (GROQ_GPT_OSS.has(model)) return { reasoningEffort: level === "off" ? "low" : level };
  if (model.startsWith("qwen/")) return { reasoningEffort: level === "off" ? "none" : level, reasoningFormat: "parsed" };
  return undefined;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const bool = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
const positive = (value: unknown): number | undefined => (typeof value === "number" && value > 0 ? value : undefined);

/**
 * GET an OpenAI-style `{ data: [...] }` model list with the key as a Bearer token (the only place the key goes), one
 * entry per item that has a string `id`. Anything else in an item is read by `entry` when it has the expected shape.
 */
async function fetchCatalog(url: string, apiKey: string, signal: AbortSignal, entry: (item: Json) => ModelCatalogEntry) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${apiKey}` }, signal });
  if (!res.ok) throw new Error(`${url} answered ${res.status}.`);
  const body: unknown = await res.json();
  if (!isObject(body) || !Array.isArray(body.data)) throw new Error(`${url} did not answer with a model list.`);
  return body.data.filter((item): item is Json => isObject(item) && typeof item.id === "string" && item.id !== "").map(entry);
}

/** Whether a HUMAIN Node model is reachable over Chat Completions, from its `node` object; undefined when it can't tell. */
function humainChat(node: Json): boolean | undefined {
  const formats = node.supported_formats;
  if (Array.isArray(formats) && formats.length && formats.every((f) => typeof f === "string"))
    return formats.some((f) => /chat/i.test(f as string));
  return typeof node.api_interface === "string" && node.api_interface ? /chat/i.test(node.api_interface) : undefined;
}

// Option names checked against the installed SDKs on 2026-11-08 (@ai-sdk/openai 4.0, google 4.0, xai 5.0, deepseek 3.0,
// mistral 4.0, @openrouter/ai-sdk-provider 3.1) and on 2026-12-06 (@ai-sdk/openai-compatible 3.0.86: `name`, `baseURL`,
// `apiKey`, `includeUsage`; @ai-sdk/groq 4.0.77: `reasoningEffort` none|default|low|medium|high, `reasoningFormat`
// parsed|raw|hidden). Literal import specifiers: bundlers and Vercel's tracer follow them.
export const PROVIDERS: Record<string, ProviderSpec> = {
  anthropic: {
    id: "anthropic",
    pkg: "@ai-sdk/anthropic",
    envKey: "ANTHROPIC_API_KEY",
    label: "Claude",
    load: async (apiKey) => (await import("@ai-sdk/anthropic")).createAnthropic({ apiKey }),
    // Claude Opus 5.5 always thinks; effort sets how much. "default" fallbacks re-run a declined request on another model.
    reasoning: (level) => ({ effort: level === "off" ? "low" : level, fallbacks: "default" }),
  },
  openai: {
    id: "openai",
    pkg: "@ai-sdk/openai",
    envKey: "OPENAI_API_KEY",
    label: "OpenAI",
    load: async (apiKey) => (await import("@ai-sdk/openai")).createOpenAI({ apiKey }),
    reasoning: (level) => ({ reasoningEffort: level === "off" ? "minimal" : level, reasoningSummary: "auto" }),
    transcription: async (apiKey) => (await import("@ai-sdk/openai")).createOpenAI({ apiKey }).transcription,
    speech: async (apiKey) => (await import("@ai-sdk/openai")).createOpenAI({ apiKey }).speech,
    realtime: async (apiKey) => (await import("@ai-sdk/openai")).createOpenAI({ apiKey }).experimental_realtime,
  },
  google: {
    id: "google",
    pkg: "@ai-sdk/google",
    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    label: "Gemini",
    load: async (apiKey) => (await import("@ai-sdk/google")).createGoogleGenerativeAI({ apiKey }),
    reasoning: (level) => ({ thinkingConfig: { thinkingLevel: level === "off" ? "minimal" : level, includeThoughts: true } }),
    transcription: async (apiKey) => (await import("@ai-sdk/google")).createGoogleGenerativeAI({ apiKey }).transcription,
    speech: async (apiKey) => (await import("@ai-sdk/google")).createGoogleGenerativeAI({ apiKey }).speech,
    realtime: async (apiKey) => (await import("@ai-sdk/google")).createGoogleGenerativeAI({ apiKey }).experimental_realtime,
  },
  deepseek: {
    id: "deepseek",
    pkg: "@ai-sdk/deepseek",
    envKey: "DEEPSEEK_API_KEY",
    label: "DeepSeek",
    load: async (apiKey) => (await import("@ai-sdk/deepseek")).createDeepSeek({ apiKey }),
    reasoning: (level) => (level === "off" || level === "medium" ? undefined : { reasoningEffort: level }),
  },
  xai: {
    id: "xai",
    pkg: "@ai-sdk/xai",
    envKey: "XAI_API_KEY",
    label: "Grok",
    load: async (apiKey) => (await import("@ai-sdk/xai")).createXai({ apiKey }),
    reasoning: (level) => ({ reasoningEffort: level === "off" ? "none" : level, reasoningSummary: "auto" }),
    // no speech loader: xAI has one voice model and its factory takes no id, so `xai/<model>` could not mean anything
    transcription: async (apiKey) => (await import("@ai-sdk/xai")).createXai({ apiKey }).transcription,
    realtime: async (apiKey) => (await import("@ai-sdk/xai")).createXai({ apiKey }).experimental_realtime,
  },
  mistral: {
    id: "mistral",
    pkg: "@ai-sdk/mistral",
    envKey: "MISTRAL_API_KEY",
    label: "Mistral",
    load: async (apiKey) => (await import("@ai-sdk/mistral")).createMistral({ apiKey }),
    reasoning: (level) => ({ reasoningEffort: level === "off" ? "none" : level }),
    transcription: async (apiKey) => (await import("@ai-sdk/mistral")).createMistral({ apiKey }).transcription,
    speech: async (apiKey) => (await import("@ai-sdk/mistral")).createMistral({ apiKey }).speech,
    // no realtime loader: Mistral's voice sessions are created and closed by the server (LiveKit), with no browser token
  },
  openrouter: {
    id: "openrouter",
    pkg: "@openrouter/ai-sdk-provider",
    envKey: "OPENROUTER_API_KEY",
    label: "OpenRouter",
    gateway: false,
    load: async (apiKey) => (await import("@openrouter/ai-sdk-provider")).createOpenRouter({ apiKey }),
    reasoning: (level) => (level === "off" ? undefined : { reasoning: { effort: level } }),
  },
  humain: {
    id: "humain",
    pkg: "@ai-sdk/openai-compatible",
    envKey: "HUMAIN_NODE_API_KEY",
    label: "HUMAIN",
    gateway: false,
    // Node is a pass-through gateway with no SDK of its own; the compatible package sends only standard Chat Completions
    // fields. includeUsage asks for stream usage, which the handler's usage metadata reads.
    load: async (apiKey) =>
      (await import("@ai-sdk/openai-compatible")).createOpenAICompatible({
        name: "humain",
        baseURL: "https://api.node.humain.com/v1",
        apiKey,
        includeUsage: true,
      }),
    // Node documents no reasoning field and forwards unknown ones upstream: send nothing. Streamed reasoning still shows.
    reasoning: () => undefined,
    // per key: the list holds only what this key may use, each with a `node` object of capabilities
    models: (apiKey, signal) =>
      fetchCatalog("https://api.node.humain.com/v1/models", apiKey, signal, (item) => {
        const node = isObject(item.node) ? item.node : {};
        return {
          id: item.id as string,
          tools: bool(node.supports_function_calling),
          streaming: bool(node.supports_streaming),
          chat: humainChat(node),
          maxOutputTokens: positive(node.max_output_tokens),
        };
      }),
  },
  groq: {
    id: "groq",
    pkg: "@ai-sdk/groq",
    envKey: "GROQ_API_KEY",
    label: "Groq",
    gateway: false,
    load: async (apiKey) => (await import("@ai-sdk/groq")).createGroq({ apiKey }),
    reasoning: (level, model) => groqReasoning(level, model),
    transcription: async (apiKey) => (await import("@ai-sdk/groq")).createGroq({ apiKey }).transcription,
    models: (apiKey, signal) =>
      fetchCatalog("https://api.groq.com/openai/v1/models", apiKey, signal, (item) => ({
        id: item.id as string,
        maxOutputTokens: positive(item.max_completion_tokens),
      })),
  },
  // ---------- speech-only providers: no `load`, so a chat id never resolves to them ----------
  elevenlabs: {
    id: "elevenlabs",
    pkg: "@ai-sdk/elevenlabs",
    envKey: "ELEVENLABS_API_KEY",
    label: "ElevenLabs",
    gateway: false,
    reasoning: () => undefined,
    transcription: async (apiKey) => (await import("@ai-sdk/elevenlabs")).createElevenLabs({ apiKey }).transcription,
    speech: async (apiKey) => (await import("@ai-sdk/elevenlabs")).createElevenLabs({ apiKey }).speech,
  },
  deepgram: {
    id: "deepgram",
    pkg: "@ai-sdk/deepgram",
    envKey: "DEEPGRAM_API_KEY",
    label: "Deepgram",
    gateway: false,
    reasoning: () => undefined,
    transcription: async (apiKey) => (await import("@ai-sdk/deepgram")).createDeepgram({ apiKey }).transcription,
    speech: async (apiKey) => (await import("@ai-sdk/deepgram")).createDeepgram({ apiKey }).speech,
  },
};

/** The providers with a chat model (`load`): the only prefixes a chat id resolves to. */
const isChatProvider = (prefix: string): boolean => PROVIDERS[prefix]?.load !== undefined;
/** Their ids, in order, for messages that list them (the v0.6.0 list: speech-only providers are not in it). */
const chatProviderIds = (): string[] => Object.keys(PROVIDERS).filter(isChatProvider);

/** The gateway's key; Vercel also signs functions in with an OIDC token. */
const GATEWAY_KEYS = ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"] as const;
const gatewayKey = (env: Env): string | undefined => GATEWAY_KEYS.map((k) => env[k]).find(Boolean);

/** A model id, taken apart. */
export interface ParsedModelId {
  /** The provider's id, `"gateway"` for an unknown prefix, or `"anthropic"` for a bare Claude id. */
  provider: string;
  /** What the provider receives (`openrouter/anthropic/claude-opus-5.5` → `anthropic/claude-opus-5.5`). */
  model: string;
  /** The id as used: trimmed, with the prefix lower-cased (`" Groq/openai/gpt-oss-120b "` → `groq/openai/gpt-oss-120b`). */
  id: string;
}

/**
 * Split `"<provider>/<model>"` at the first slash; a bare id is Anthropic's (the historical default). Surrounding
 * whitespace is trimmed and the prefix is case-insensitive (`Groq/…`, `HUMAIN/…`); the model part is kept byte for byte.
 */
export function parseModelId(id: ModelId): ParsedModelId {
  const trimmed = id.trim();
  const slash = trimmed.indexOf("/");
  if (slash === -1) return { provider: "anthropic", model: trimmed, id: trimmed };
  const prefix = trimmed.slice(0, slash).toLowerCase();
  const rest = trimmed.slice(slash + 1);
  if (!rest) throw new TypeError(`Model id "${trimmed}" has no model after the provider prefix.`);
  const normalized = `${prefix}/${rest}`;
  const known = isChatProvider(prefix);
  return { provider: known ? prefix : "gateway", model: known ? rest : normalized, id: normalized };
}

/** Levenshtein distance, for near-miss prefixes and model names (short strings only). */
function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++)
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = current;
  }
  return previous[b.length]!;
}

/** Model families people type as a prefix, and the provider that serves them (D14). */
const FAMILIES: Record<string, string> = { claude: "anthropic", gpt: "openai", gemini: "google", llama: "groq" };

/** Real AI Gateway prefixes within edit distance 2 of a provider: never a typo (`zai/…` is Z.ai, not `xai`). */
const GATEWAY_VENDORS = new Set(["zai"]);

const BARE_HINT = "A bare id is read as an Anthropic model; write `<provider>/<model>` for another provider.";

/** The offline hint for an id (D10, D14): a bare id that isn't Claude's, or a prefix that looks like a mistyped provider. */
function modelIdHint(id: string): string {
  const slash = id.indexOf("/");
  if (slash === -1) return id.startsWith("claude") ? "" : BARE_HINT;
  const prefix = id.slice(0, slash);
  const rest = id.slice(slash + 1);
  if (isChatProvider(prefix) || GATEWAY_VENDORS.has(prefix)) return "";
  if (prefix === "grok") return `Unknown provider "grok". Did you mean "groq" (Groq) or "xai" (Grok models)?`;
  const family = FAMILIES[prefix];
  if (family)
    return `Unknown provider "${prefix}". Did you mean "${family}"? It serves the ${prefix} models: write ${family}/<id as ${PROVIDERS[family]!.label} lists it>.`;
  let nearest = "";
  let best = 3;
  for (const name of chatProviderIds()) {
    const d = distance(prefix, name);
    if (d < best && d < prefix.length) [nearest, best] = [name, d];
  }
  return nearest ? `Unknown provider "${prefix}". Did you mean "${nearest}"? (${nearest}/${rest})` : "";
}

/**
 * The chat provider closest to a mistyped name (`"openaii"` → `"openai"`), or `""` when none is within two edits: what
 * a start-up error suggests for a server model's `provider`.
 */
export function nearestChatProvider(name: string): string {
  let nearest = "";
  let best = 3;
  for (const id of chatProviderIds()) {
    const d = distance(name, id);
    if (d < best && d < name.length) [nearest, best] = [id, d];
  }
  return nearest;
}

/** True for a provider with a chat model (`load`): what a server model's `provider` must be, besides `"gateway"`. */
export const hasChatModel = (provider: string): boolean => isChatProvider(provider);

/** The env vars that hold a provider or gateway key, in `PROVIDERS` order: the values the server hands `onSecret`. */
export const providerKeyNames = (): string[] => [...new Set([...Object.values(PROVIDERS).map((spec) => spec.envKey), ...GATEWAY_KEYS])];

/** Why a model can't run (sync, no SDK loaded): which env var(s) would make it work. */
export interface ModelAvailability {
  enabled: boolean;
  provider: string;
  /** The env vars that would enable it (any one of them). Empty when enabled. */
  missingEnv: string[];
  /** For the 503 and the server log: names the variable(s) to set. Empty when enabled. */
  message: string;
  /** True when the gateway will serve this id (no provider key, a gateway key, a slash id). */
  viaGateway: boolean;
  /**
   * What the id probably meant, found offline: a mistyped provider (`humian/…`: `Did you mean "humain"?`), a model
   * family used as a prefix (`claude/…`), or a bare id that isn't Claude's. Empty when nothing looks wrong. Part of
   * `message` when disabled; when a gateway key enables the id anyway, the handler logs it once.
   */
  hint: string;
}

/** Whether `id` can run with `env`, and what to set when it can't. Never imports an SDK, never calls the network. */
export function modelAvailability(id: ModelId, env: Env): ModelAvailability {
  const parsed = parseModelId(id);
  const { provider, model } = parsed;
  id = parsed.id;
  const spec = PROVIDERS[provider];
  const gateway = gatewayKey(env);
  const hint = modelIdHint(id);
  if (spec && env[spec.envKey]) return { enabled: true, provider, missingEnv: [], message: "", viaGateway: false, hint };
  // the gateway takes any "a/b" id, except a hosted catalog's (gateway: false) and bare ids (a dash-vs-dot mismatch)
  const gatewayOk = id.includes("/") && spec?.gateway !== false;
  if (gateway && (gatewayOk || !spec))
    return { enabled: true, provider: spec ? provider : "gateway", missingEnv: [], message: "", viaGateway: true, hint };
  const missing = spec ? [spec.envKey, ...(gatewayOk ? [GATEWAY_KEYS[0]] : [])] : [GATEWAY_KEYS[0]];
  const alt =
    spec && provider !== "openrouter" && env.OPENROUTER_API_KEY && !id.includes("/")
      ? ` (or use openrouter/${provider}/${model.replace(/-(\d)-(\d)$/, "-$1.$2")} with your OPENROUTER_API_KEY)`
      : "";
  const message = spec
    ? `Set ${missing.join(" or ")} on the server to use ${id}${alt}.`
    : `Set AI_GATEWAY_API_KEY on the server to use ${id} through the AI Gateway, or pick a provider: ${chatProviderIds().join(", ")}.`;
  return {
    enabled: false,
    provider: spec ? provider : "gateway",
    missingEnv: missing,
    message: hint ? `${message} ${hint}` : message,
    viaGateway: false,
    hint,
  };
}

/** A model that can't be built: the handler answers 503 with `message`. */
export class ModelUnavailableError extends Error {
  override name = "ModelUnavailableError";
  constructor(
    message: string,
    /**
     * `missing_env`: the provider's key is not set. `missing_package`: its package is not installed. `unknown_provider`:
     * the prefix names no provider. `unsupported_kind`: the provider has no model of the asked kind (a transcription,
     * speech or realtime id naming a provider without one).
     */
    readonly code: "missing_env" | "missing_package" | "unknown_provider" | "unsupported_kind",
  ) {
    super(message);
  }
}

const isModuleNotFound = (err: unknown, depth = 0): boolean => {
  if (!err || depth > 3) return false;
  const e = err as { code?: string; message?: string; cause?: unknown };
  if (e.code === "ERR_MODULE_NOT_FOUND" || e.code === "MODULE_NOT_FOUND") return true;
  if (/Cannot find (module|package)|Failed to (resolve|fetch dynamically imported) module/i.test(String(e.message ?? err))) return true;
  return isModuleNotFound(e.cause, depth + 1); // bundlers and test runners wrap the loader's error
};

/** Factories per provider, built once per key (one module load, one client). */
const factories = new Map<string, Promise<(modelId: string) => LanguageModel>>();

/**
 * A `LanguageModel` for `id`: the provider's package with its key, else the AI Gateway. Rejects with
 * `ModelUnavailableError` when the key is missing or the package isn't installed.
 */
export async function resolveModel(id: ModelId, env: Env): Promise<{ model: LanguageModel; provider: string }> {
  const availability = modelAvailability(id, env);
  if (!availability.enabled)
    throw new ModelUnavailableError(availability.message, availability.provider === "gateway" ? "unknown_provider" : "missing_env");
  const { provider, model, id: normalized } = parseModelId(id);
  if (availability.viaGateway) {
    const key = gatewayKey(env)!;
    let factory = factories.get(`gateway:${key}`);
    if (!factory) {
      factory = Promise.resolve((modelId: string) => createGateway({ apiKey: env.AI_GATEWAY_API_KEY })(modelId));
      factories.set(`gateway:${key}`, factory);
    }
    return { model: (await factory)(normalized), provider: availability.provider };
  }
  const spec = PROVIDERS[provider]!;
  const apiKey = env[spec.envKey]!;
  let factory = factories.get(`${provider}:${apiKey}`);
  if (!factory) {
    factory = spec.load!(apiKey).catch((err: unknown) => {
      factories.delete(`${provider}:${apiKey}`);
      if (isModuleNotFound(err)) {
        throw new ModelUnavailableError(
          `Install ${spec.pkg} on the server to use ${normalized} (pnpm add ${spec.pkg}).`,
          "missing_package",
        );
      }
      throw err;
    });
    factories.set(`${provider}:${apiKey}`, factory);
  }
  return { model: withStreaming(spec, apiKey, model, (await factory)(model)), provider };
}

// ---------- models that cannot stream (D16) ----------

/** `<provider>:<model>` pairs that answered a streamed request with "streaming not supported", for this process. */
const nonStreaming = new Set<string>();

/** The provider's answer to a streamed request for a model that only answers whole (HUMAIN Node: 400 `non_stream_required`). */
const STREAMING_REFUSED = /non_stream_required|streaming is not supported/i;

const isStreamingRefused = (err: unknown): boolean =>
  APICallError.isInstance(err) && err.statusCode === 400 && STREAMING_REFUSED.test(`${err.message}\n${err.responseBody ?? ""}`);

/**
 * Streams when the model can, and otherwise serves the step through `doGenerate` with simulated streaming. Used when the
 * catalog has not said yet whether the model streams: production never waits for the catalog (D15), so the first
 * request may come first. A 400 "streaming is not supported" marks the model for the rest of the process and the same
 * step is served once more, whole; any other error is rethrown unchanged, and a failing `doGenerate` is not retried.
 */
function streamingFallback(key: string): LanguageModelMiddleware {
  const simulated = simulateStreamingMiddleware();
  return {
    specificationVersion: "v4",
    wrapStream: async (options) => {
      if (nonStreaming.has(key)) return simulated.wrapStream!(options);
      try {
        return await options.doStream();
      } catch (err) {
        if (!isStreamingRefused(err)) throw err;
        nonStreaming.add(key);
        return simulated.wrapStream!(options);
      }
    },
  };
}

/**
 * `model`, wrapped so a model that cannot stream still answers (D16): the handler always streams, and a host such as
 * HUMAIN Node refuses a streamed request for some models (400 `non_stream_required`) while answering the same request
 * whole. A model the cached catalog lists with `streaming: false`, or one that refused earlier in this process, gets
 * the AI SDK's simulated streaming (its text arrives in one piece; tool calls and reasoning are still their own parts).
 * Any other model of a provider with a catalog gets the fallback, which streams until the provider refuses. Only the
 * cache is read: building a model never fetches the catalog or waits for it. Providers without a catalog are returned
 * as they are. `wrapLanguageModel` keeps `provider` and `modelId`, so labels, telemetry and `GET` are unchanged.
 */
function withStreaming(spec: ProviderSpec, apiKey: string, modelId: string, model: LanguageModel): LanguageModel {
  if (!spec.models || typeof model === "string") return model;
  const key = `${spec.id}:${modelId}`;
  const listed = cachedCatalog(spec, apiKey)?.find((entry) => entry.id === modelId);
  if (listed?.streaming === false || nonStreaming.has(key)) return wrapLanguageModel({ model, middleware: simulateStreamingMiddleware() });
  return wrapLanguageModel({ model, middleware: streamingFallback(key) });
}

/**
 * The `providerOptions` for a reasoning level: the provider's own spelling, keyed by its id. With an `id`, a provider's
 * own spec also gets the provider-side model (`openai/gpt-oss-120b` for `groq/openai/gpt-oss-120b`), so a host can send
 * only what that model accepts; without one it decides for no model in particular. Through the gateway the upstream
 * provider's object is passed as is, keyed by the id's prefix.
 */
export function providerOptionsFor(provider: string, level: ReasoningLevel, id?: string): ProviderOptions | undefined {
  if (provider === "gateway") {
    const target = id ? parseModelId(id).id.split("/")[0]! : provider;
    const options = PROVIDERS[target]?.reasoning(level);
    return options ? { [target]: options } : undefined;
  }
  const options = PROVIDERS[provider]?.reasoning(level, id ? parseModelId(id).model : undefined);
  return options ? { [provider]: options } : undefined;
}

/** Shorter values are not masked: they would blank common substrings, and no real provider key is that short. */
const MIN_MASKED_KEY_LENGTH = 8;

/**
 * `text` with the server's own provider keys replaced by `[REDACTED]`: the value of every provider's `envKey` and of
 * the gateway keys, matched exactly, each at least 8 characters long (unset and empty ones are ignored). Masking by
 * value rather than by format: the core `secretKey` detector misses a Groq key (`gsk_…`) and HUMAIN's format is not
 * documented. The handler runs it over everything it logs or returns from a model failure, since a provider may echo
 * the key in its error text.
 */
export function maskProviderKeys(text: string, env: Env): string {
  const keys = [...Object.values(PROVIDERS).map((spec) => spec.envKey), ...GATEWAY_KEYS]
    .map((name) => env[name])
    .filter((value): value is string => typeof value === "string" && value.length >= MIN_MASKED_KEY_LENGTH)
    .sort((a, b) => b.length - a.length); // a key that contains another is masked whole
  let masked = text;
  for (const key of keys) masked = masked.split(key).join("[REDACTED]");
  return masked;
}

// ---------- model lists: listModels, checkModel (D15) ----------

/** How long a provider's model list is reused, per provider and key. */
const CATALOG_TTL_MS = 10 * 60 * 1000;
/** How long a model list may take before the check gives up (`unverified`). */
const CATALOG_TIMEOUT_MS = 5000;

/**
 * Model lists per `provider:key`: the request in flight or done (`resolved` once it is, for `resolveModel`, which
 * reads it without waiting), and when it goes stale. Failures are not kept.
 */
type CachedCatalog = { expires: number; entries: Promise<ModelCatalogEntry[]>; resolved?: ModelCatalogEntry[] };
const catalogs = new Map<string, CachedCatalog>();

/** The provider's model list for this key if it is cached, fresh and already answered; never fetches. */
function cachedCatalog(spec: ProviderSpec, apiKey: string): ModelCatalogEntry[] | undefined {
  const cached = catalogs.get(`${spec.id}:${apiKey}`);
  return cached && cached.expires > Date.now() ? cached.resolved : undefined;
}

/** `spec.models`, cached for 10 minutes per key, given up after `timeoutMs` (the fetch is aborted). */
function catalogFor(spec: ProviderSpec, apiKey: string, timeoutMs = CATALOG_TIMEOUT_MS): Promise<ModelCatalogEntry[]> {
  const key = `${spec.id}:${apiKey}`;
  const cached = catalogs.get(key);
  if (cached && cached.expires > Date.now()) return cached.entries;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`${spec.label}'s model list took longer than ${timeoutMs} ms.`));
    }, timeoutMs);
  });
  const entries = Promise.race([spec.models!(apiKey, controller.signal), late]).finally(() => clearTimeout(timer));
  const record: CachedCatalog = { expires: Date.now() + CATALOG_TTL_MS, entries };
  entries.then(
    (list) => {
      record.resolved = list;
    },
    () => {
      if (catalogs.get(key) === record) catalogs.delete(key);
    },
  );
  catalogs.set(key, record);
  return entries;
}

/**
 * The model ids `env`'s key can use with `provider` (`"groq"`, `"humain"`), each in `<provider>/<id>` form, ready for
 * `WEB_AGENTS_MODEL`. Read from the provider's own list (cached for 10 minutes per key); the key goes only to that
 * provider. Rejects with a readable error when the provider has no list in this release, the key is not set, or the
 * list can't be read.
 *
 * @example
 * console.log(await listModels("humain", process.env)); // ["humain/humain-m3", …]
 */
export async function listModels(provider: CatalogProviderId, env: Env): Promise<string[]> {
  const name = provider.trim().toLowerCase();
  const spec = isChatProvider(name) ? PROVIDERS[name] : undefined;
  if (!spec) throw new TypeError(`Unknown provider "${provider}". Pick one of: ${chatProviderIds().join(", ")}.`);
  if (!spec.models) throw new Error(`${spec.label}'s model list is not read in this release; see its own docs for model ids.`);
  const apiKey = env[spec.envKey];
  if (!apiKey) throw new Error(`Set ${spec.envKey} to list ${spec.label}'s models.`);
  return (await catalogFor(spec, apiKey)).map((entry) => `${name}/${entry.id}`);
}

/** What `checkModel` found. */
export interface ModelCheck {
  /** `ok`: in the provider's list; `unknown`: not in it; `unverified`: no list to check against (no catalog, no key, a failed or slow fetch). */
  status: "ok" | "unknown" | "unverified";
  /** For `unknown`: up to three listed ids, closest first, each in `<provider>/<id>` form. */
  suggestions: string[];
  /**
   * For `ok`: what the list says this model lacks, one sentence each: a fix to make (no tool calling, not over Chat
   * Completions, a lower output cap), or a note for what the chat works around (no streaming: simulated, D16).
   */
  problems: string[];
  /** Every id the list holds, in `<provider>/<id>` form (empty when `unverified`). */
  models: string[];
}

/** Options for `checkModel`. */
export interface CheckModelOptions {
  /** The output cap the handler sends; a model whose list entry caps output lower gets a problem line. Default: not checked. */
  maxOutputTokens?: number;
  /** How long the model list may take, in ms. Default 5000. */
  timeoutMs?: number;
}

const loose = (id: string): string => id.toLowerCase().replace(/[^a-z0-9]/g, "");
const tail = (id: string): string => id.slice(id.indexOf("/") + 1);

/**
 * Up to three listed ids close to `wanted`, ranked: the same id ignoring case and punctuation; the same name with the
 * vendor segment missing (`gpt-oss-120b` → `openai/gpt-oss-120b`); a listed id that starts with it
 * (`llama-3.3-70b` → `llama-3.3-70b-versatile`); then edit distance, within about a third of the name.
 */
function suggest(wanted: string, listed: readonly string[]): string[] {
  const w = loose(wanted);
  const ranks: ((id: string) => boolean)[] = [
    (id) => loose(id) === w,
    (id) => id.includes("/") && loose(tail(id)) === w,
    (id) => loose(id).startsWith(w) || (id.includes("/") && loose(tail(id)).startsWith(w)),
  ];
  const picked: string[] = [];
  for (const rank of ranks) for (const id of listed) if (rank(id) && !picked.includes(id)) picked.push(id);
  const limit = Math.max(2, Math.ceil(wanted.length / 3));
  const near = listed
    .filter((id) => !picked.includes(id))
    .map((id) => ({
      id,
      d: Math.min(distance(wanted.toLowerCase(), id.toLowerCase()), distance(wanted.toLowerCase(), tail(id).toLowerCase())),
    }))
    .filter(({ d }) => d <= limit)
    .sort((a, b) => a.d - b.d);
  return [...picked, ...near.map(({ id }) => id)].slice(0, 3);
}

/** What the list says `entry` lacks, one sentence per mismatch (streaming is a note: the chat simulates it, D16). */
function problemsOf(id: string, entry: ModelCatalogEntry, label: string, maxOutputTokens?: number): string[] {
  const problems: string[] = [];
  if (entry.tools === false)
    problems.push(`${id} does not support tool calling, which the chat needs to use the page: pick another model.`);
  if (entry.streaming === false) problems.push(`${id} does not stream; the chat simulates streaming, so its text arrives in one piece.`);
  if (entry.chat === false)
    problems.push(`${id} is not served over Chat Completions, the only API this release reaches ${label} through: pick another model.`);
  if (entry.maxOutputTokens && maxOutputTokens && entry.maxOutputTokens < maxOutputTokens)
    problems.push(
      `${id} caps output at ${entry.maxOutputTokens} tokens, below the configured ${maxOutputTokens}: set maxOutputTokens (WEB_AGENTS_MAX_OUTPUT_TOKENS where the route reads it) to ${entry.maxOutputTokens} or less.`,
    );
  return problems;
}

/**
 * Checks `id` against its provider's own model list for `env`'s key: `ok` with any capability problems, `unknown` with
 * up to three suggestions, or `unverified` when there is nothing to check against (a provider without a list in this
 * release, no key, a failed or slow fetch). Never throws, never refuses anything: the provider's answer to the model
 * call is the truth; this only explains it. The list is cached for 10 minutes per provider and key.
 *
 * @example
 * const { status, suggestions } = await checkModel("groq/gpt-oss-120b", process.env);
 * // "unknown", ["groq/openai/gpt-oss-120b", "groq/openai/gpt-oss-20b"]
 */
export async function checkModel(id: ModelId, env: Env, options: CheckModelOptions = {}): Promise<ModelCheck> {
  const unverified: ModelCheck = { status: "unverified", suggestions: [], problems: [], models: [] };
  let parsed: ParsedModelId;
  try {
    parsed = parseModelId(id);
  } catch {
    return unverified;
  }
  const spec = PROVIDERS[parsed.provider];
  const apiKey = spec ? env[spec.envKey] : undefined;
  if (!spec?.models || !apiKey) return unverified;
  let entries: ModelCatalogEntry[];
  try {
    entries = await catalogFor(spec, apiKey, options.timeoutMs);
  } catch {
    return unverified;
  }
  const models = entries.map((entry) => `${spec.id}/${entry.id}`);
  const entry = entries.find((e) => e.id === parsed.model);
  if (entry) return { status: "ok", suggestions: [], problems: problemsOf(parsed.id, entry, spec.label, options.maxOutputTokens), models };
  const suggestions = suggest(
    parsed.model,
    entries.map((e) => e.id),
  ).map((m) => `${spec.id}/${m}`);
  return { status: "unknown", suggestions, problems: [], models };
}

/** The warning for a check (one line, then one per problem), or undefined when there is nothing to say. */
export function modelCheckWarning(id: string, check: ModelCheck): string | undefined {
  if (check.status === "unverified" || (check.status === "ok" && !check.problems.length)) return undefined;
  const parsed = parseModelId(id);
  const label = PROVIDERS[parsed.provider]?.label ?? parsed.provider;
  if (check.status === "ok") return [`${parsed.id} may not work with the chat:`, ...check.problems.map((p) => `  - ${p}`)].join("\n");
  const head = `${parsed.id} is not in ${label}'s model list for this key.`;
  const still = `The request still goes to ${label}, whose answer decides.`;
  if (check.suggestions.length) return `${head} Did you mean ${check.suggestions.join(", ")}? ${still}`;
  const shown = check.models.slice(0, 10).join(", ");
  return `${head} Nothing there is close; it lists ${check.models.length} model(s): ${shown}${check.models.length > 10 ? ", …" : ""}. ${still}`;
}

/** Ids already warned about, per key: the dev server and the handler print a check once between them. */
const warnedChecks = new Set<string>();

/**
 * Prints the check's warning through `log`, once per id and key in this process (the Vite plugin warns at start, the
 * handler on first use: whichever comes first).
 */
export function reportModelCheck(id: string, env: Env, check: ModelCheck, log: (line: string) => void): void {
  const warning = modelCheckWarning(id, check);
  if (!warning) return;
  const parsed = parseModelId(id);
  const spec = PROVIDERS[parsed.provider];
  const once = `${parsed.id}\n${spec ? (env[spec.envKey] ?? "") : ""}`;
  if (warnedChecks.has(once)) return;
  warnedChecks.add(once);
  log(warning);
}

// ---------- transcription, speech and realtime models (D30, D34) ----------

/**
 * A kind of model besides the chat's language model: `transcription` (speech to text, `transcribe`), `speech` (text to
 * speech, `generateSpeech`) or `realtime` (a speech-to-speech session the browser joins with a short-lived token).
 */
export type VoiceModelKind = "transcription" | "speech" | "realtime";

/** How each kind is named in a sentence. */
const KIND_WORDS: Record<VoiceModelKind, string> = {
  transcription: "transcription model",
  speech: "speech model",
  realtime: "realtime session credential",
};

/** An example id per kind, for the messages. */
const KIND_EXAMPLE: Record<VoiceModelKind, string> = {
  transcription: "elevenlabs/scribe_v2",
  speech: "openai/gpt-4o-mini-tts",
  realtime: "openai/gpt-realtime",
};

/**
 * Realtime providers whose loader is kept but whose credential cannot carry the server's session yet, with why. The
 * endpoint reports them not enabled (the reason in the server log) rather than hand the browser a session without the
 * server's instructions (R-VOICE-8).
 *
 * xAI: `@ai-sdk/xai` 5.0.39 `XaiRealtimeModel.doCreateClientSecret` posts only `{ expires_after }` to
 * `/realtime/client_secrets` (xAI's endpoint "does not support" a `session` field), so the instructions would have to
 * come from the browser's `session.update`.
 */
const REALTIME_NOT_READY: Readonly<Record<string, string>> = {
  xai: "xAI realtime is not supported yet: its session credential cannot carry the server's instructions (xAI takes the session configuration only from the browser), so the agent's instructions could not be kept server-side.",
};

/** Why `provider` cannot run a hosted realtime session yet, or undefined when it can. */
export function realtimeNotReady(provider: string): string | undefined {
  return REALTIME_NOT_READY[provider.toLowerCase()];
}

/**
 * The providers that offer `kind`, in `PROVIDERS` order: those whose spec has that loader (for `realtime`, not one
 * kept off by `realtimeNotReady`).
 *
 * @example
 * providersFor("realtime"); // ["openai", "google"]
 */
export function providersFor(kind: VoiceModelKind): string[] {
  return Object.values(PROVIDERS)
    .filter((spec) => spec[kind] !== undefined && !(kind === "realtime" && realtimeNotReady(spec.id)))
    .map((spec) => spec.id);
}

/**
 * Checks a transcription, speech or realtime id offline and takes it apart: `<provider>/<model>`, the prefix one of
 * `PROVIDERS` that offers `kind`, the model part sent unchanged. Throws a `ModelUnavailableError` whose message says
 * what to write instead: `unknown_provider` for a bare id or an unknown prefix (naming the closest provider, as for
 * chat ids), `unsupported_kind` for a provider without a model of that kind (listing those that have one). There is
 * no AI Gateway fallback for these kinds: every id resolves through its provider's own key. Handlers call it when they
 * are created, so a misconfigured endpoint fails at start, not on the first request.
 *
 * @example
 * parseVoiceModelId("elevenlabs/scribe_v2", "transcription"); // { provider: "elevenlabs", model: "scribe_v2", id: "elevenlabs/scribe_v2" }
 * parseVoiceModelId("anthropic/claude-sonnet-5-5", "transcription"); // throws: Claude (anthropic) has no transcription model …
 */
export function parseVoiceModelId(id: string, kind: VoiceModelKind): ParsedModelId {
  const trimmed = id.trim();
  const offering = `Providers with a ${KIND_WORDS[kind]}: ${providersFor(kind).join(", ")}.`;
  const slash = trimmed.indexOf("/");
  if (slash === -1)
    throw new ModelUnavailableError(
      `"${trimmed}" names no provider: write a ${KIND_WORDS[kind].split(" ")[0]} model as <provider>/<model>, e.g. ${KIND_EXAMPLE[kind]}. ${offering}`,
      "unknown_provider",
    );
  const prefix = trimmed.slice(0, slash).toLowerCase();
  const rest = trimmed.slice(slash + 1);
  if (!rest) throw new TypeError(`Model id "${trimmed}" has no model after the provider prefix.`);
  const spec = PROVIDERS[prefix];
  if (!spec) {
    let nearest = "";
    let best = 3;
    for (const name of Object.keys(PROVIDERS)) {
      const d = distance(prefix, name);
      if (d < best && d < prefix.length) [nearest, best] = [name, d];
    }
    const guess = nearest ? ` Did you mean "${nearest}"? (${nearest}/${rest})` : "";
    throw new ModelUnavailableError(`Unknown provider "${prefix}" in ${trimmed}.${guess} ${offering}`, "unknown_provider");
  }
  if (!spec[kind])
    throw new ModelUnavailableError(`${spec.label} (${spec.id}) has no ${KIND_WORDS[kind]}. ${offering}`, "unsupported_kind");
  return { provider: prefix, model: rest, id: `${prefix}/${rest}` };
}

/**
 * Whether a transcription, speech or realtime id can run with `env`: the same shape as `modelAvailability`, so a
 * handler logs `message` (it names the variable) and answers the browser with its not-configured code only. Throws
 * like `parseVoiceModelId` for an id no key could enable. Never imports an SDK, never calls the network.
 */
export function voiceModelAvailability(id: string, kind: VoiceModelKind, env: Env): ModelAvailability {
  const parsed = parseVoiceModelId(id, kind);
  const spec = PROVIDERS[parsed.provider]!;
  const notReady = kind === "realtime" ? realtimeNotReady(spec.id) : undefined;
  if (notReady)
    return {
      enabled: false,
      provider: spec.id,
      missingEnv: [],
      message: `${notReady} Use ${providersFor("realtime").join(" or ")}.`,
      viaGateway: false,
      hint: "",
    };
  if (env[spec.envKey]) return { enabled: true, provider: spec.id, missingEnv: [], message: "", viaGateway: false, hint: "" };
  return {
    enabled: false,
    provider: spec.id,
    missingEnv: [spec.envKey],
    message: `Set ${spec.envKey} on the server to use ${parsed.id} as a ${KIND_WORDS[kind]}.`,
    viaGateway: false,
    hint: "",
  };
}

/** Voice factories per kind, provider and key (one module load, one client each). */
const voiceFactories = new Map<string, Promise<unknown>>();

/** The provider's loader for `kind`, loaded once per key; missing key and missing package become `ModelUnavailableError`. */
async function loadVoice<T>(id: string, kind: VoiceModelKind, env: Env): Promise<{ loaded: T; parsed: ParsedModelId }> {
  const availability = voiceModelAvailability(id, kind, env);
  if (!availability.enabled) throw new ModelUnavailableError(availability.message, "missing_env");
  const parsed = parseVoiceModelId(id, kind);
  const spec = PROVIDERS[parsed.provider]!;
  const apiKey = env[spec.envKey]!;
  const key = `${kind}:${spec.id}:${apiKey}`;
  let loaded = voiceFactories.get(key);
  if (!loaded) {
    const loader = spec[kind] as (apiKey: string) => Promise<unknown>;
    loaded = loader(apiKey).catch((err: unknown) => {
      voiceFactories.delete(key);
      if (isModuleNotFound(err)) {
        throw new ModelUnavailableError(`Install ${spec.pkg} on the server to use ${parsed.id} (pnpm add ${spec.pkg}).`, "missing_package");
      }
      throw err;
    });
    voiceFactories.set(key, loaded);
  }
  return { loaded: (await loaded) as T, parsed };
}

/**
 * A transcription model for `<provider>/<model>` (`elevenlabs/scribe_v2`, `openai/gpt-4o-transcribe`), built with the
 * provider's own package and key, for `transcribe({ model, audio })`. Rejects with `ModelUnavailableError`: the key
 * (`missing_env`) or the package (`missing_package`) is missing; throws for an id no provider of that kind matches.
 */
export async function resolveTranscriptionModel(
  id: TranscriptionModelId,
  env: Env,
): Promise<{ model: ProviderTranscriptionModel; provider: string }> {
  const { loaded, parsed } = await loadVoice<(modelId: string) => ProviderTranscriptionModel>(id, "transcription", env);
  return { model: loaded(parsed.model), provider: parsed.provider };
}

/**
 * A speech model for `<provider>/<model>` (`openai/gpt-4o-mini-tts`, `elevenlabs/eleven_flash_v2_5`), for
 * `generateSpeech({ model, text, voice })`. Rejects like `resolveTranscriptionModel`.
 */
export async function resolveSpeechModel(id: SpeechModelId, env: Env): Promise<{ model: ProviderSpeechModel; provider: string }> {
  const { loaded, parsed } = await loadVoice<(modelId: string) => ProviderSpeechModel>(id, "speech", env);
  return { model: loaded(parsed.model), provider: parsed.provider };
}

/**
 * The realtime factory for `<provider>/<model>` (`openai/gpt-realtime`) with the server's key, and the provider-side
 * model id to pass it: `realtime.getToken({ model, sessionConfig, expiresAfterSeconds })` mints the short-lived
 * credential the browser connects with. The key itself never leaves the server. Rejects like `resolveTranscriptionModel`.
 */
export async function resolveRealtimeModel(
  id: RealtimeModelId,
  env: Env,
): Promise<{ realtime: Experimental_RealtimeFactory; model: string; provider: string }> {
  const { loaded, parsed } = await loadVoice<Experimental_RealtimeFactory>(id, "realtime", env);
  return { realtime: loaded, model: parsed.model, provider: parsed.provider };
}

/** Test seam: forget loaded providers, model lists, models that refused to stream and printed warnings. */
export const _resetModelCache = (): void => {
  voiceFactories.clear();
  factories.clear();
  catalogs.clear();
  nonStreaming.clear();
  warnedChecks.clear();
};
