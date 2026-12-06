/**
 * Turns a model call's failure into words for the page and one line for the server log.
 *
 * Without this every provider failure reached the chat as "had a problem answering": a revoked key, an empty account
 * and a provider outage looked the same, and the cause sat in a stack trace in the server terminal.
 */
import { getRedactor, type Redactor } from "@webmcp-agents/core/redact";
import { APICallError, RetryError } from "ai";

/** What went wrong with the model call, as the chat shows it. */
export interface ModelErrorDescription {
  /** Shown in the chat. Says what happened; in development it ends with the provider's own message. */
  message: string;
  /** One line for the server log: the status, the provider's message and, when the provider sent one, its request id. */
  log: string;
}

const GENERIC = "The assistant had a problem answering. Try again.";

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

function category(err: APICallError, text: string): string {
  const status = err.statusCode ?? 0;
  if (USAGE_LIMIT.test(text)) return "The AI provider account has reached its usage limit, so the assistant can't answer right now.";
  if (status === 429 && RATE_LIMIT_CODE.test(text)) return "The AI provider is rate-limiting requests. Try again in a moment.";
  if (status === 402 || OUT_OF_CREDITS.test(text))
    return "The AI provider account is out of credits, so the assistant can't answer right now.";
  if (status === 401 || status === 403) return "The AI provider rejected the server's API key, so the assistant can't answer right now.";
  if (status === 404) return "The AI provider doesn't offer the model this server is set to use.";
  if (status === 413) return "The request is too large for the AI provider's limits. Start a new conversation or try again in a moment.";
  if (status === 429) return "The AI provider is rate-limiting requests. Try again in a moment.";
  if (status >= 500) return "The AI provider is having trouble right now. Try again in a moment.";
  return GENERIC;
}

/**
 * Describes a failed model call. `dev` (default: NODE_ENV is not "production") adds the provider's message to the
 * chat's text, so a misconfigured server says why in the page; production keeps it to the category. Both texts pass
 * through `redact` (default: the process's redactor, `getRedactor()`): a provider's message can echo an API key.
 * The provider's request id (`x-request-id` or `request-id` header) is appended to `log` only, never to `message`.
 * `suggestion` (a model id from the provider's own list, `checkModel`) ends the development message for a 404
 * (`Did you mean groq/llama-3.3-70b-versatile?`); production never shows it, a key's model list is account information.
 */
export function describeModelError(
  err: unknown,
  dev = isDev(),
  redact: Redactor = getRedactor(),
  suggestion?: string,
): ModelErrorDescription {
  const raw = describe(err, dev, suggestion);
  return { message: redact.text(raw.message), log: redact.text(raw.log) };
}

function describe(err: unknown, dev: boolean, suggestion?: string): ModelErrorDescription {
  const cause = unwrap(err);
  if (!APICallError.isInstance(cause)) {
    const text = cause instanceof Error ? cause.message : String(cause);
    return { message: dev && text ? `${GENERIC} (${text})` : GENERIC, log: text };
  }
  const text = providerMessage(cause);
  const message = category(cause, matchText(cause));
  const status = cause.statusCode ? `${cause.statusCode} ` : "";
  const id = requestId(cause);
  const detailed = dev && text ? `${message} (${status}${text})` : message;
  return {
    message: dev && suggestion && cause.statusCode === 404 ? `${detailed} Did you mean ${suggestion}?` : detailed,
    log: `${status}${cause.url ? `from ${cause.url}: ` : ""}${text}${id ? `  (request id ${id})` : ""}`,
  };
}

/** Development unless NODE_ENV is "production": what decides whether a page sees detail (provider text, suggestions). */
export function isDev(): boolean {
  return typeof process !== "undefined" && process.env?.NODE_ENV !== "production";
}
