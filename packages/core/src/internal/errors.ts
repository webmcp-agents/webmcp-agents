/**
 * Error codes: what the chat shows is chosen by code, never by the text a server or adapter sent, so a page in any
 * language explains every failure, and a 0.4.0 server (which sends fewer codes) still gets translated text.
 */

/** Every failure the chat can explain, by code. `unknown` is the fallback for anything else. */
export type ChatErrorCode =
  | "chat_disabled"
  | "rate_limited"
  | "daily_limit"
  | "bad_request"
  | "network"
  | "session"
  // the chat's `model` names a model the server does not define
  | "unknown_model"
  | "busy"
  | "provider_auth"
  | "model_unavailable"
  | "provider_limit"
  | "request_too_large"
  | "max_steps"
  | "aborted"
  | "run_failed"
  // the microphone (dictation, a voice conversation): blocked, absent, an insecure page, any other capture failure
  | "microphone_blocked"
  | "microphone_missing"
  | "microphone_insecure"
  | "microphone_failed"
  // a voice engine: an endpoint without its key, a language it lacks, WebGPU missing, none in this browser, a phrase
  // over the endpoint's limit, any other failure
  | "voice_not_configured"
  | "voice_language_unsupported"
  | "voice_needs_webgpu"
  | "voice_unavailable"
  // the server offers voice mode, and the page cannot load its provider's package
  | "voice_mode_unavailable"
  | "voice_limit"
  | "voice_not_heard"
  | "voice_failed"
  // read-aloud: no voice speaks the reply's language, a text over the speech endpoint's limit, any other synthesis failure
  | "speech_language"
  | "speech_too_long"
  | "speech_failed"
  | "unknown";

/** Every code the catalog has a message for (`ChatMessages["errors"]`). */
export const CHAT_ERROR_CODES: readonly ChatErrorCode[] = [
  "chat_disabled",
  "rate_limited",
  "daily_limit",
  "bad_request",
  "network",
  "session",
  "unknown_model",
  "busy",
  // a model call's failure, as the chat handler's stream names it (`Error [<code>]: …`)
  "provider_auth",
  "model_unavailable",
  "provider_limit",
  "request_too_large",
  "max_steps",
  "aborted",
  "run_failed",
  // the microphone and the voice engines (`VoiceError.code`)
  "microphone_blocked",
  "microphone_missing",
  "microphone_insecure",
  "microphone_failed",
  "voice_not_configured",
  "voice_language_unsupported",
  "voice_needs_webgpu",
  "voice_unavailable",
  "voice_mode_unavailable",
  "voice_limit",
  "voice_not_heard",
  "voice_failed",
  // read-aloud (`VoiceError.code` from a speaker, or the speech endpoint's refusal)
  "speech_language",
  "speech_too_long",
  "speech_failed",
  "unknown",
];

/**
 * Codes only the endpoint sends, and what the person reads for each: they are not catalog keys. A refused origin or a
 * server failure means nothing the person can act on (`unknown`); an endpoint that is down for now is `busy`.
 */
const SERVER_ONLY: Record<string, ChatErrorCode> = {
  forbidden: "unknown",
  method_not_allowed: "unknown",
  server_error: "unknown",
  forbidden_origin: "unknown",
  unavailable: "busy",
  session_required: "session",
  model_not_allowed: "unknown_model",
};

/**
 * The catalog code for a failure's code: one of ours as is, a server-only code mapped to what the person can act on,
 * and anything else (missing, unknown, not a string) `unknown`.
 *
 * @example
 * chatErrorCode("rate_limited"); // "rate_limited"
 * chatErrorCode("forbidden_origin"); // "unknown"
 * chatErrorCode(undefined); // "unknown"
 */
export function chatErrorCode(code: unknown): ChatErrorCode {
  if (typeof code !== "string") return "unknown";
  if ((CHAT_ERROR_CODES as readonly string[]).includes(code)) return code as ChatErrorCode;
  return SERVER_ONLY[code] ?? "unknown";
}
