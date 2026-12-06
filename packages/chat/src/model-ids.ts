/**
 * Model id types, shared by `/agent` and `/server`. Type-only: nothing here reaches a bundle.
 *
 * An id is `<provider>/` followed by the id exactly as the provider's own model list shows it (`groq/openai/gpt-oss-120b`
 * for Groq's `openai/gpt-oss-120b`). The prefix is case-insensitive and surrounding whitespace is ignored; the rest is
 * sent unchanged.
 */

/**
 * Ids an editor suggests while a `model` string is typed: the handler's default, the ids the docs use and Groq's
 * production chat models. Hand-kept, never imported from a provider package (they are optional peers, and a type import
 * from one that is not installed breaks the consumer's type-check). HUMAIN Node ids are per key, so none is listed:
 * `listModels("humain", env)` gives yours. A stale entry blocks nobody: `ModelId` takes any string.
 */
export type KnownModelId =
  | "anthropic/claude-opus-5-5"
  | "anthropic/claude-sonnet-5-5"
  | "openai/gpt-5.5"
  | "google/gemini-3-pro"
  | "deepseek/deepseek-v4"
  | "anthropic/claude-opus-5.5"
  | "openrouter/anthropic/claude-opus-5.5"
  | "openrouter/deepseek/deepseek-v4"
  | "groq/llama-3.3-70b-versatile"
  | "groq/llama-3.1-8b-instant"
  | "groq/openai/gpt-oss-120b"
  | "groq/openai/gpt-oss-20b";

/**
 * A model id: a known one (offered by the editor) or any other `"<provider>/<model>"` string. `(string & {})` keeps the
 * suggestions while accepting every string.
 */
export type ModelId = KnownModelId | (string & {});
