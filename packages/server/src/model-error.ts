/**
 * Turns a model call's failure into words for the page and one line for the server log.
 *
 * Without this every provider failure reached the chat as "had a problem answering": a revoked key, an empty account
 * and a provider outage looked the same, and the cause sat in a stack trace in the server terminal.
 */
import { getRedactor, type Redactor } from "@webmcp-agents/core/redact";
import { APICallError, RetryError } from "ai";

/**
 * The category of a failed model call, as the chat's error catalog names it (`ChatErrorCode`). The widget picks its
 * text by code, so a page in any language explains the failure; the server's sentence is English only.
 */
export type ModelErrorCode =
  | "provider_limit"
  | "provider_auth"
  | "model_unavailable"
  | "request_too_large"
  | "rate_limited"
  | "busy"
  | "unknown";

/** What went wrong with the model call, as the chat shows it. */
export interface ModelErrorDescription {
  /** Shown in the chat. Says what happened; in development it ends with the provider's own message. */
  message: string;
  /** One line for the server log: the status, the provider's message and, when the provider sent one, its request id. */
  log: string;
  /**
   * The failure's catalog code, chosen with `sentence` so the two never disagree. The stream sends it as
   * `Error [<code>]: <sentence>`, and the widget shows its own translated text for it.
   */
  code: ModelErrorCode;
  /** The category sentence alone, without the provider's text (redacted). */
  sentence: string;
  /**
   * Development only: the status and the provider's text, then `Did you mean <id>?` when there is a suggestion
   * (redacted). Production leaves it out: the provider's text and a key's model list stay in the server log.
   */
  detail?: string;
}

const GENERIC = "The assistant had a problem answering. Try again.";

// Node answers an id the key cannot use with 400 "Unsupported model: <id>", not a 404 (D17).
const UNKNOWN_MODEL = /unsupported model|model_not_found/i;

// OpenAI: 429 insufficient_quota; Anthropic: 400 "credit balance is too low"; others: 402.
const OUT_OF_CREDITS = /insufficient_quota|credit balance|no credits|out of credits|billing|quota exceeded|exceeded your current quota/i;

// Node: 429 with one of these codes in the body. A cap does not lift in a moment, so it is not worded as a rate limit.
const USAGE_LIMIT = /weekly_cap_exceeded|quota_exceeded|partner_credit_limit_exceeded/i;

// Groq's rate-limit message links to its billing page, which OUT_OF_CREDITS would read as an empty account.
const RATE_LIMIT_CODE = /rate_limit_exceeded/i;

// A request id is quoted to support, so it goes in the log; anything else in the header could forge a log line.
const REQUEST_ID = /^[\w.:-]{1,128}$/;

/** The provider error behind AI SDK's retry wrapper, if there is one. */
function unwrap(err: unknown): unknown {
  if (RetryError.isInstance(err)) return err.lastError ?? err;
  return err;
}

function providerMessage(err: APICallError): string {
  return (err.message || err.responseBody || "").trim().slice(0, 300);
}

/** What the categories match against: both SDKs put only the provider's `error.message` in `err.message`, codes sit in the body. */
function matchText(err: APICallError): string {
  return `${err.message ?? ""}\n${typeof err.responseBody === "string" ? err.responseBody : ""}`;
}

/** The provider's `x-request-id` (or `request-id`) header, when it is a plain id. */
function requestId(err: APICallError): string | undefined {
  const headers = err.responseHeaders;
  if (!headers) return undefined;
  for (const [name, value] of Object.entries(headers)) {
    const key = name.toLowerCase();
    if ((key === "x-request-id" || key === "request-id") && typeof value === "string" && REQUEST_ID.test(value)) return value;
  }
  return undefined;
}

/** The sentence and its code, picked together so the page's text and the server's never name different causes. */
function category(err: APICallError, text: string): { code: ModelErrorCode; sentence: string } {
  const status = err.statusCode ?? 0;
  const is = (code: ModelErrorCode, sentence: string) => ({ code, sentence });
  if (USAGE_LIMIT.test(text))
    return is("provider_limit", "The AI provider account has reached its usage limit, so the assistant can't answer right now.");
  if (status === 429 && RATE_LIMIT_CODE.test(text))
    return is("rate_limited", "The AI provider is rate-limiting requests. Try again in a moment.");
  // before the credits text: Groq's 413 (tokens per minute) links to its billing page too
  if (status === 413)
    return is(
      "request_too_large",
      "The request is too large for the AI provider's limits. Start a new conversation or try again in a moment.",
    );
  if (status === 402 || OUT_OF_CREDITS.test(text))
    return is("provider_limit", "The AI provider account is out of credits, so the assistant can't answer right now.");
  if (status === 401 || status === 403)
    return is("provider_auth", "The AI provider rejected the server's API key, so the assistant can't answer right now.");
  if (status === 404 || (status === 400 && UNKNOWN_MODEL.test(text)))
    return is("model_unavailable", "The AI provider doesn't offer the model this server is set to use.");
  if (status === 429) return is("rate_limited", "The AI provider is rate-limiting requests. Try again in a moment.");
  if (status >= 500) return is("busy", "The AI provider is having trouble right now. Try again in a moment.");
  return is("unknown", GENERIC);
}

/**
 * Describes a failed model call. `dev` (default: NODE_ENV is not "production") adds the provider's message to the
 * chat's text, so a misconfigured server says why in the page; production keeps it to the category. Both texts pass
 * through `redact` (default: the process's redactor, `getRedactor()`): a provider's message can echo an API key.
 * The provider's request id (`x-request-id` or `request-id` header) is appended to `log` only, never to `message`.
 * `suggestion` (a model id from the provider's own list, `checkModel`) ends the development message and `detail` when
 * the model is not offered (a 404, or HUMAIN's 400 "Unsupported model") (`Did you mean groq/openai/gpt-oss-120b?`);
 * production never shows it, a key's model list is account information. `code` and `sentence` are what the stream
 * sends (`Error [<code>]: <sentence>`), `detail` the line after it in development.
 */
export function describeModelError(
  err: unknown,
  dev = isDev(),
  redact: Redactor = getRedactor(),
  suggestion?: string,
): ModelErrorDescription {
  const raw = describe(err, dev, suggestion);
  return {
    message: redact.text(raw.message),
    log: redact.text(raw.log),
    code: raw.code,
    sentence: redact.text(raw.sentence),
    ...(raw.detail !== undefined && { detail: redact.text(raw.detail) }),
  };
}

function describe(err: unknown, dev: boolean, suggestion?: string): ModelErrorDescription {
  const cause = unwrap(err);
  if (!APICallError.isInstance(cause)) {
    const text = cause instanceof Error ? cause.message : String(cause);
    return {
      message: dev && text ? `${GENERIC} (${text})` : GENERIC,
      log: text,
      code: "unknown",
      sentence: GENERIC,
      ...(dev && text && { detail: text }),
    };
  }
  const text = providerMessage(cause);
  const { code, sentence } = category(cause, matchText(cause));
  const status = cause.statusCode ? `${cause.statusCode} ` : "";
  const id = requestId(cause);
  const hint = dev && suggestion && code === "model_unavailable" ? ` Did you mean ${suggestion}?` : "";
  const detailed = dev && text ? `${sentence} (${status}${text})` : sentence;
  const detail = dev ? `${status}${text}`.trim() + hint : "";
  return {
    message: detailed + hint,
    log: `${status}${cause.url ? `from ${cause.url}: ` : ""}${text}${id ? `  (request id ${id})` : ""}`,
    code,
    sentence,
    ...(detail && { detail: detail.trim() }),
  };
}

/** The codes a voice endpoint passes on from a provider failure; anything else is `voice_failed`. */
const VOICE_PROVIDER_CODES = ["provider_auth", "provider_limit", "rate_limited", "model_unavailable"] as const;

/** A voice endpoint's answer to a failed provider call: what the page words, and the status that carries it. */
export interface VoiceFailure {
  /** `provider_auth` (the server's key was refused), `provider_limit`, `rate_limited`, `model_unavailable`, or `voice_failed`. */
  code: (typeof VOICE_PROVIDER_CODES)[number] | "voice_failed";
  /**
   * 424 for a refused key, 429 for a limit, else 502. The realtime credential travels through the AI SDK's own
   * fetch, which keeps only the status of a failed answer: a refused key needs a status of its own to reach the page.
   */
  status: number;
  /** The server log's line: status, provider message and request id, masked by `redact`. */
  log: string;
}

/**
 * A provider failure that is not an `APICallError` but names its status in its text, as a realtime credential's does
 * (`OpenAI realtime client secret request failed: 401 {…}`): rebuilt as one, so it is sorted like any other.
 */
function asApiCallError(err: unknown): unknown {
  if (APICallError.isInstance(unwrap(err))) return err;
  const text = err instanceof Error ? err.message : String(err);
  const match = /\bfailed: (\d{3})\b\s*([\s\S]*)$/.exec(text);
  if (!match) return err;
  return new APICallError({ message: text, url: "", requestBodyValues: {}, statusCode: Number(match[1]), responseBody: match[2] ?? "" });
}

/** Sorts a voice provider's failure (a transcription, a speech call, a realtime credential) like the chat's. */
export function voiceFailure(err: unknown, redact: Redactor = getRedactor()): VoiceFailure {
  const described = describeModelError(asApiCallError(err), false, redact);
  const code = (VOICE_PROVIDER_CODES as readonly string[]).includes(described.code)
    ? (described.code as VoiceFailure["code"])
    : "voice_failed";
  const status = code === "provider_auth" ? 424 : code === "provider_limit" || code === "rate_limited" ? 429 : 502;
  return { code, status, log: described.log };
}

/** Development unless NODE_ENV is "production": what decides whether a page sees detail (provider text, suggestions). */
export function isDev(): boolean {
  return typeof process !== "undefined" && process.env?.NODE_ENV !== "production";
}
