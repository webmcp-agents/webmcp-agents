/**
 * Server-only configuration. `server-only` makes importing this from a client component a build error, and the taint
 * makes passing a key's value to a client component a runtime error: two fences around the secrets.
 */
import "server-only";
import { experimental_taintUniqueValue as taintUniqueValue } from "react";
import { modelAvailability, PROVIDERS, parseModelId } from "@webmcp-agents/chat/server";

const model = process.env.WEB_AGENTS_MODEL?.trim() || "anthropic/claude-sonnet-5-5";

/**
 * Every variable that can hold a model key: each provider's, the AI Gateway's (Vercel's OIDC token too), and the
 * speech-only providers' that /api/transcribe and /api/speech can use. /api/realtime uses the chat providers' keys.
 */
const KEY_VARIABLES = [
  ...new Set([
    ...Object.values(PROVIDERS).map((spec) => spec.envKey),
    "AI_GATEWAY_API_KEY",
    "VERCEL_OIDC_TOKEN",
    "ELEVENLABS_API_KEY",
    "DEEPGRAM_API_KEY",
  ]),
];

/** The key the model runs with: its provider's (`GROQ_API_KEY` for `groq/…`), or the gateway's when it serves the id. */
function modelKey(id: string): string | undefined {
  try {
    const { provider } = parseModelId(id);
    if (modelAvailability(id, process.env).viaGateway) return process.env.AI_GATEWAY_API_KEY ?? process.env.VERCEL_OIDC_TOKEN;
    const spec = PROVIDERS[provider];
    return spec ? process.env[spec.envKey] : undefined;
  } catch {
    // a malformed id: the chat handler reports it; every key is still fenced below
    return undefined;
  }
}

export const env = {
  /** The key the model uses (see WEB_AGENTS_MODEL in .env.example). */
  apiKey: modelKey(model),
  model,
};

// Every key that is set, not only the model's: an agent's own model, or the gateway, may use another one.
for (const name of KEY_VARIABLES) {
  const value = process.env[name];
  // React refuses to serialize this exact string to the client for the lifetime of `process`
  if (value) taintUniqueValue("The API key never leaves the server. Call /api/chat instead.", process, value);
}
