/**
 * Quotes on the server (D20, R-SEL-5, R-SEL-7, R-SEL-10): each `data-quote` UI part of a user message becomes a text
 * part `<quote page="/path">…</quote>`, in place (before the person's text, where the browser put it). The quote's text
 * and its page are escaped, so a passage that contains `</quote>` cannot end its own block; the page is kept only when
 * it is a same-origin path (it comes from the browser, so it is untrusted like the rest of the body). The formatting is
 * `../quote-format`, shared with the on-device agent: one text for both models.
 */
import type { TextPart } from "ai";
import { type QuoteData, quoteBlock } from "@webmcp-agents/core/internal";
import type { AgentMessage } from "@webmcp-agents/core/internal";

/** The UI part a quote travels as (`toUIMessages` in `adapter/wire.ts` writes it). */
export const QUOTE_DATA_PART = "data-quote";

/**
 * `convertDataPart` for `createAgentUIStream`: a `data-quote` part becomes its quote block; every other data part is
 * left out (what the AI SDK does without the option).
 */
export function convertQuotePart(part: { type: string; data?: unknown }): TextPart | undefined {
  if (part.type !== QUOTE_DATA_PART || !part.data || typeof part.data !== "object") return undefined;
  return { type: "text", text: quoteBlock(part.data as QuoteData) };
}

/** True when any message of the conversation carries a quote: the system prompt then gets {@link QUOTES_NOTE}. */
export function hasQuotes(messages: readonly Pick<AgentMessage, "parts">[]): boolean {
  return messages.some((m) => m.parts.some((p) => p.type === "quote"));
}
