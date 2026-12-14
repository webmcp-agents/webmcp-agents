/** Small pieces several modules agree on. Pure: the server imports them too. */

/**
 * The request header a page sends a session challenge's token in, on its manifest `GET` (the agent server's
 * `session.challenge`). Named for the library, never a vendor. Here so the browser side needs nothing from the server's.
 */
export const CHALLENGE_HEADER = "x-web-agents-challenge";

/** What a tool call the user stopped answers (code `cancelled`); the session shows it as cancelled, not failed. */
export const CANCELLED = "Error [cancelled]: Cancelled by the user.";

/** True for a tool error that is a cancellation (also the uncoded text conversations saved before codes carried). */
export const isCancelled = (text: string): boolean => text.startsWith("Error [cancelled]") || text.startsWith("Cancelled by the user");

/** What a call to a tool that isn't on the page answers (code `unavailable`): from the page, or from the server. */
export const notOnPage = (tool: string): string =>
  `Error [unavailable]: Tool "${tool}" is not on this page right now. Use a tool you have to get to the page that has it.`;

/** Hosts that serve other vendors' models: an id under one of them reads "<Model> via <Host>". */
const HOSTS: Record<string, string> = { openrouter: "OpenRouter", groq: "Groq", humain: "HUMAIN" };

/** Words whose casing a capital first letter gets wrong. */
const CASING: Record<string, string> = {
  gpt: "GPT",
  oss: "OSS",
  humain: "HUMAIN",
  minimax: "MiniMax",
  deepseek: "DeepSeek",
};

/** A one- or two-digit version token: the `5` and `5` of `claude-opus-5-5` (not `70b`, `3.3` or a date). */
const VERSION_PART = /^\d{1,2}$/;

/**
 * A readable model name from an id: "anthropic/claude-opus-5-5" → "Claude Opus 5.5", "openai/gpt-5.5" → "GPT-5.5",
 * "openrouter/deepseek/deepseek-v4" → "DeepSeek V4 via OpenRouter", "groq/llama-3.3-70b-versatile" → "Llama 3.3 70B
 * Versatile via Groq", "groq/openai/gpt-oss-120b" → "GPT-OSS 120B via Groq", "humain/humain-m3" → "HUMAIN M3" (no
 * suffix when the model's name already starts with the host's). Client-safe (the cloud adapter labels itself with it).
 */
export function displayName(id: string): string {
  const segments = id.split("/");
  const host = segments.length > 1 ? HOSTS[segments[0]!] : undefined;
  const tokens = (segments.at(-1) ?? id).split("-").filter(Boolean);
  // a dash between two short number tokens is a version dot: claude-opus-5-5 → 5.5; llama-3.3-70b and gpt-5-mini stay
  const words: string[] = [];
  tokens.forEach((token, i) => {
    if (i > 0 && VERSION_PART.test(token) && VERSION_PART.test(tokens[i - 1]!)) words[words.length - 1] += `.${token}`;
    else words.push(token);
  });
  const name = words
    .map((w) => CASING[w.toLowerCase()] ?? (/^v\d/i.test(w) || /^\d/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/^GPT (\S+)/, "GPT-$1");
  return host && !name.toLowerCase().startsWith(host.toLowerCase()) ? `${name} via ${host}` : name;
}

let counter = 0;
/**
 * Where a test kit puts its id source (`@webmcp-agents/testing/setup` does): a function from prefix to id, so a test
 * makes the same ids every run. `Symbol.for`, so every copy of this package (source and dist) reads the same slot.
 */
const ID_SLOT = Symbol.for("web-agents.ids");

/** A unique message id: `prefix-<time>-<n>`, or the installed test id source's (`u-1`, `a-1`…). */
export const newId = (prefix: string): string =>
  (globalThis as { [ID_SLOT]?: (prefix: string) => string })[ID_SLOT]?.(prefix) ??
  `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** Caps on a request. Generous enough for long chats (the client trims the oldest messages past `messages`). */
export const LIMITS = {
  bodyBytes: 1024 * 1024,
  messages: 160,
  parts: 40,
  text: 8000,
  reasoning: 32_000,
  tools: 48,
  description: 1024,
  schemaBytes: 8192,
  /** Quoted passages on one message (`QuotePart`): the composer adds no ninth, the server refuses one. */
  quotes: 8,
  /** Characters in one quote: longer selections are cut to this and marked `shortened`. */
  quote: 2000,
  /** A tool result's `structuredContent`, serialised (JSON characters): the data a catalog answer carries. */
  structuredContentBytes: 8192,
  /**
   * A sealed server-tool value (`AgentPart.sealed`, `sealedInput`), in characters: the largest plaintext a server seals
   * (`structuredContentBytes`, 8192 bytes) plus the sealing overhead measured for it, 2784 characters ("v1." + an
   * 11-character session fingerprint + "." + a 16-character IV + "." + base64url of the ciphertext and its 16-byte
   * GCM tag: 10976 for 8192 bytes; `sealed.test.ts` checks the number). Raised by exactly that overhead.
   */
  sealed: 8192 + 2784,
} as const;

/**
 * Tool names the chat server answers itself (agent skills): a page tool with one of these names is never offered or
 * called, and a call to one is answered by the server within its own response (`tool-output-available`).
 */
export const SERVER_TOOL_NAMES: readonly string[] = ["load_skill", "read_skill_file"];

/** The W3C `traceparent` format; an all-zero trace or span id is invalid too. */
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

/**
 * A `traceparent` header value if it is a valid W3C version-00 one, else `undefined` (a malformed header is ignored,
 * never an error).
 */
export function validTraceparent(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = TRACEPARENT.exec(value.trim());
  if (!m || /^0+$/.test(m[1]!) || /^0+$/.test(m[2]!)) return undefined;
  return value.trim();
}
