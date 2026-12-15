/**
 * The agent server's models, by name (`createWebMCPAgentServer({ models: { fast, smart } })`): the page sends a name,
 * never a provider or a model id, and the server alone knows what each name runs. Checked when the server is created:
 * a provider that does not exist throws with the closest one; a missing key is named once in the log and turns the
 * model off (the manifest says so), so a deployment without a key starts and explains itself.
 */
import type { ChatProviderId, ServerModelSpec } from "@webmcp-agents/core/internal";
import { hasChatModel, type LanguageModelInstance, modelAvailability, nearestChatProvider } from "./models";

/** One entry of `models`: a provider and its model id, or a model instance (`openai("gpt-5.5")`, a test's mock). */
export type ServerModel = ServerModelSpec | LanguageModelInstance;

/** The name `models` uses when the server sets none: the model of `WEB_AGENTS_MODEL`, else the handler's default. */
export const DEFAULT_MODEL_NAME = "default";

/** A model name as the page may send it: 1 to 64 letters, digits, `_`, `.` or `-`. */
export const MODEL_NAME = /^[a-zA-Z0-9_.-]{1,64}$/;

/** A server model, checked: what it runs (an id or an instance) and whether its key is set. */
export interface ResolvedServerModel {
  /** The name the page sends. */
  name: string;
  /** `"<provider>/<model>"` as the resolver reads it, or the instance. */
  model: string | LanguageModelInstance;
  /** Its own output cap per step (`maxOutputTokens` on the entry); unset means the default. */
  maxOutputTokens?: number;
  /** False when its key is missing (named in `message`, for the log only). */
  enabled: boolean;
  /** What to set when it is off; empty when on. Never sent to the browser. */
  message: string;
}

// an instance has a `provider` too ("openai.chat"): what tells them apart is that only an instance streams
const isSpec = (value: unknown): value is ServerModelSpec =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as ServerModelSpec).provider === "string" &&
  typeof (value as Partial<LanguageModelInstance>).doStream !== "function";

/** The id the resolver reads for a spec: `<provider>/<model>`, or the model alone through the gateway. */
export function serverModelId(spec: ServerModelSpec): string {
  const model = String(spec.model).trim();
  return spec.provider === "gateway" ? model : `${spec.provider.trim().toLowerCase()}/${model}`;
}

/**
 * Check every model when the server is created. Throws a `TypeError` for a bad name, an empty `models`, a provider
 * that does not exist (with the closest one: `Unknown provider "openaii". Did you mean "openai"?`), an empty model, or
 * a gateway id without a vendor. Without `models`, one model named `"default"`: `WEB_AGENTS_MODEL`, else `fallback`.
 */
export function resolveServerModels(
  models: Readonly<Record<string, ServerModel>> | undefined,
  env: Record<string, string | undefined>,
  fallback: string,
): ResolvedServerModel[] {
  if (models === undefined) {
    const id = env.WEB_AGENTS_MODEL?.trim() || fallback;
    return [{ name: DEFAULT_MODEL_NAME, model: id, ...availabilityOf(id, env) }];
  }
  const entries = Object.entries(models);
  if (!entries.length)
    throw new TypeError('[webmcp-agents] models is empty: name at least one, e.g. { fast: { provider: "openai", model: "gpt-5.5" } }.');
  return entries.map(([name, entry]) => {
    if (!MODEL_NAME.test(name)) {
      throw new TypeError(`[webmcp-agents] The model name ${JSON.stringify(name)} is invalid: use 1–64 letters, digits, "_", "." or "-".`);
    }
    if (!isSpec(entry)) {
      if (typeof entry === "object" && entry !== null) return { name, model: entry, enabled: true, message: "" };
      throw new TypeError(`[webmcp-agents] models.${name} must be { provider, model } or a model instance.`);
    }
    const provider = entry.provider.trim().toLowerCase() as ChatProviderId;
    if (provider !== "gateway" && !hasChatModel(provider)) {
      const nearest = nearestChatProvider(provider);
      throw new TypeError(`Unknown provider "${entry.provider}".${nearest ? ` Did you mean "${nearest}"?` : ""}`);
    }
    if (typeof entry.model !== "string" || !entry.model.trim()) throw new TypeError(`[webmcp-agents] models.${name} has no model id.`);
    if (provider === "gateway" && !entry.model.includes("/")) {
      throw new TypeError(`[webmcp-agents] models.${name}: a gateway model is "<vendor>/<model>", e.g. "zai/glm-5".`);
    }
    const cap = entry.maxOutputTokens;
    if (cap !== undefined && (!Number.isInteger(cap) || cap < 1)) {
      throw new TypeError(`[webmcp-agents] models.${name}.maxOutputTokens must be a positive integer, got ${JSON.stringify(cap)}.`);
    }
    const id = serverModelId({ ...entry, provider } as ServerModelSpec);
    return { name, model: id, ...(cap !== undefined && { maxOutputTokens: cap }), ...availabilityOf(id, env) };
  });
}

function availabilityOf(id: string, env: Record<string, string | undefined>): { enabled: boolean; message: string } {
  const { enabled, message } = modelAvailability(id, env);
  return { enabled, message };
}
