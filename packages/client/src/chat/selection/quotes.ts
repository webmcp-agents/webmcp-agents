/**
 * The composer's pending quotes as plain data (R-SEL-4): added in order, at most `LIMITS.quotes` (8), each cut to
 * `LIMITS.quote` (2,000) characters and marked `shortened`, never the same text twice. React-free.
 */
import { LIMITS } from "@webmcp-agents/core/internal";
import type { QuoteInput } from "@webmcp-agents/core/internal";
import type { PendingQuote, QuoteRefusal } from "./types";

/** `text` cut to `LIMITS.quote` characters (never inside a surrogate pair), and whether it was cut. */
export function clipQuote(text: string): { text: string; shortened: boolean } {
  if (text.length <= LIMITS.quote) return { text, shortened: false };
  let end = LIMITS.quote;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return { text: text.slice(0, end), shortened: true };
}

let seq = 0;

/** What adding a quote did. */
export type AddQuoteResult =
  | { ok: true; quotes: PendingQuote[]; quote: PendingQuote }
  | { ok: false; quotes: readonly PendingQuote[]; reason: QuoteRefusal | "empty" };

/**
 * Add `text` (from `path`) after the pending quotes. Refused, with the list unchanged: blank text (`empty`), a ninth
 * quote (`limit`), text already pending once cut (`duplicate`).
 */
export function addQuote(quotes: readonly PendingQuote[], text: string, path?: string): AddQuoteResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, quotes, reason: "empty" };
  const clipped = clipQuote(trimmed);
  if (quotes.some((q) => q.text === clipped.text)) return { ok: false, quotes, reason: "duplicate" };
  if (quotes.length >= LIMITS.quotes) return { ok: false, quotes, reason: "limit" };
  const quote: PendingQuote = {
    id: `wa-quote-${++seq}`,
    text: clipped.text,
    ...(clipped.shortened && { shortened: true as const }),
    ...(path && { source: { path: path.slice(0, 2000) } }),
  };
  return { ok: true, quotes: [...quotes, quote], quote };
}

/** The quotes as `session.send(text, { quotes })` takes them (no chip ids). */
export function toQuoteInputs(quotes: readonly PendingQuote[]): QuoteInput[] {
  return quotes.map(({ text, shortened, source }) => ({ text, ...(shortened && { shortened }), ...(source && { source }) }));
}
