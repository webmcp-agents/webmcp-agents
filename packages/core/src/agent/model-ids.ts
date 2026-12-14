/**
 * Model id types, shared by `/agent` and `/server`. Type-only: nothing here reaches a bundle.
 *
 * An id is `<provider>/` followed by the id exactly as the provider's own model list shows it (`groq/openai/gpt-oss-120b`
 * for Groq's `openai/gpt-oss-120b`). The prefix is case-insensitive and surrounding whitespace is ignored; the rest is
 * sent unchanged.
 */

/**
 * Ids an editor suggests while a `model` string is typed: the handler's default, the ids the docs use and Groq's chat
 * models with tool calling (Groq's list, checked on 2026-12-06; the Llama models were gone from it). Hand-kept, never imported from a provider package (they are optional peers, and a type import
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
  | "groq/openai/gpt-oss-120b"
  | "groq/openai/gpt-oss-20b"
  | "groq/qwen/qwen3.8-27b";

/**
 * A model id: a known one (offered by the editor) or any other `"<provider>/<model>"` string. `(string & {})` keeps the
 * suggestions while accepting every string.
 */
export type ModelId = KnownModelId | (string & {});

/**
 * The providers a server model can name (`createWebMCPAgentServer({ models: { fast: { provider, model } } })`): every
 * provider with a chat model, and `"gateway"` for any other `<vendor>/<model>` id served through the AI Gateway.
 */
export type ChatProviderId =
  | "anthropic"
  | "openai"
  | "google"
  | "deepseek"
  | "xai"
  | "mistral"
  | "openrouter"
  | "humain"
  | "groq"
  | "gateway";

/** The known ids of one provider, without its prefix (`"groq"` → `"openai/gpt-oss-120b" | …`): what an editor suggests. */
export type KnownModelFor<P extends string> = KnownModelId extends infer K ? (K extends `${P}/${infer M}` ? M : never) : never;

/**
 * One server model: a provider and its model id exactly as the provider lists it. `model` completes the known ids of
 * the chosen `provider` and accepts any other string.
 */
export type ServerModelSpec = {
  [P in ChatProviderId]: {
    provider: P;
    model: KnownModelFor<P> | (string & {});
    /**
     * The output cap per model step for this model, in tokens: a public demo keeps its cost down here. It must leave
     * room for reasoning on a model that always thinks. Default 8192.
     */
    maxOutputTokens?: number;
  };
}[ChatProviderId];

/**
 * Transcription ids an editor suggests (`voice.transcription` on `createWebMCPAgentServer`): the same `<provider>/<model>` rule,
 * each read from the provider package's own id list (checked 2026-12-10). Hand-kept, like `KnownModelId`.
 */
export type KnownTranscriptionModelId =
  | "elevenlabs/scribe_v2"
  | "deepgram/nova-3"
  | "openai/gpt-4o-transcribe"
  | "openai/gpt-4o-mini-transcribe"
  | "openai/whisper-1"
  | "groq/whisper-large-v3-turbo"
  | "groq/whisper-large-v3"
  | "mistral/voxtral-mini-transcribe-latest"
  | "google/gemini-3.5-transcribe";

/** A transcription model id: a known one or any other `"<provider>/<model>"` string. */
export type TranscriptionModelId = KnownTranscriptionModelId | (string & {});

/** Speech ids an editor suggests (`voice.speech` on `createWebMCPAgentServer`), from the provider packages' own lists. */
export type KnownSpeechModelId =
  | "openai/gpt-4o-mini-tts"
  | "openai/tts-1"
  | "elevenlabs/eleven_flash_v2_5"
  | "elevenlabs/eleven_multilingual_v2"
  | "deepgram/aura-2"
  | "mistral/voxtral-mini-tts-latest"
  | "google/gemini-2.5-flash-preview-tts";

/** A speech model id: a known one or any other `"<provider>/<model>"` string. */
export type SpeechModelId = KnownSpeechModelId | (string & {});

/** Realtime ids an editor suggests (`voice.realtime` on `createWebMCPAgentServer`): providers that mint a browser credential. */
export type KnownRealtimeModelId = "openai/gpt-realtime" | "openai/gpt-realtime-mini";

/** A realtime model id: a known one or any other `"<provider>/<model>"` string. */
export type RealtimeModelId = KnownRealtimeModelId | (string & {});
