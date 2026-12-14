/** A voice failure as a catalog code, so the chat words it in the page's language. */
import { CHAT_ERROR_CODES } from "@webmcp-agents/core/internal";
import type { ChatErrorCode } from "../customize/types";

/**
 * The code a voice failure carries (`VoiceError.code`, a `MicrophoneError`'s code), or `fallback` for an error
 * without a known one. An abort is not a failure: `null`.
 */
export function voiceErrorCode(err: unknown, fallback: ChatErrorCode = "voice_failed"): ChatErrorCode | null {
  const e = err as { name?: string; code?: unknown } | null;
  if (e?.name === "AbortError") return null;
  return typeof e?.code === "string" && (CHAT_ERROR_CODES as readonly string[]).includes(e.code) ? (e.code as ChatErrorCode) : fallback;
}
