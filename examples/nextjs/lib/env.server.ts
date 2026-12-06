/**
 * Server-only configuration. `server-only` makes importing this from a client component a build error, and the taint
 * makes passing the key's value to a client component a runtime error: two fences around the one secret.
 */
import "server-only";
import { experimental_taintUniqueValue as taintUniqueValue } from "react";
import { PROVIDERS, parseModelId } from "@webmcp-agents/chat/server";

const model = process.env.WEB_AGENTS_MODEL ?? "anthropic/claude-sonnet-5-5";

/** The env variable holding the model's key: its provider's (`GROQ_API_KEY` for `groq/…`), else Anthropic's. */
function keyVariable(id: string): string {
  try {
    return PROVIDERS[parseModelId(id).provider]?.envKey ?? "ANTHROPIC_API_KEY";
  } catch {
    // a malformed id: the chat handler reports it; the default key is still fenced
    return "ANTHROPIC_API_KEY";
  }
}

export const env = {
  /** The model's key, read from its provider's variable (see WEB_AGENTS_MODEL in .env.example). */
  apiKey: process.env[keyVariable(model)],
  model,
};

if (env.apiKey) {
  // React refuses to serialize this exact string to the client for the lifetime of `process`
  taintUniqueValue("The API key never leaves the server. Call /api/chat instead.", process, env.apiKey);
}
