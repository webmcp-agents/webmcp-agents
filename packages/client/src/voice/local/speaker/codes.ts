/**
 * The catalog codes the speakers put on a `VoiceError`, so the chat words each failure in the page's language.
 */
import type { ChatErrorCode } from "@webmcp-agents/core/internal";
import type { VoiceError } from "../../../chat/voice-types";

/** No voice speaks the language (R-TTS-5): the read-aloud control says so instead of speaking with the wrong voice. */
export const SPEECH_LANGUAGE: ChatErrorCode = "speech_language";
/** The text passed the speech endpoint's length limit (R-TTS-8). */
export const SPEECH_TOO_LONG: ChatErrorCode = "speech_too_long";
/** Synthesis failed: the model would not load, the endpoint answered without audio, the audio would not decode. */
export const SPEECH_FAILED: ChatErrorCode = "speech_failed";
/** The app's speech endpoint has no key or package for its model (R-MODEL-19); shared with dictation's endpoint. */
export const VOICE_NOT_CONFIGURED: ChatErrorCode = "voice_not_configured";

/** A `VoiceError`: an `Error` with the catalog `code` the chat shows (its `message` stays English, for logs). */
export function voiceError(message: string, code?: ChatErrorCode, cause?: unknown): VoiceError {
  const error = new Error(message, cause === undefined ? undefined : { cause }) as VoiceError;
  error.name = "VoiceError";
  if (code) error.code = code;
  return error;
}

/** An `AbortError`, as `fetch` and `AbortSignal` throw it. */
export function abortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") return reason;
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

/** Whether `err` is an abort (ours, `fetch`'s, a `DOMException`'s). */
export function isAbort(err: unknown): boolean {
  return (err as { name?: unknown } | null)?.name === "AbortError";
}
