/**
 * The quote chips' logic (design D7): one chip's labels (`useQuoteChip`), and a list's (`useQuotes`): what the
 * built-in chips and lists read, and what `components.QuoteChip` and `components.Quotes` get.
 */
import { useChatContext } from "../customize/context";
import type { ChatQuotesProps } from "../customize/types";
import type { QuoteInput } from "@webmcp-agents/core/internal";

/** How much of a quote names its remove button. */
const EXCERPT = 40;

/**
 * The start of a quote, on one line, for its remove button's name.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function quoteExcerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT).trimEnd()}…` : line;
}

/** What one quote chip gets (the built-in one's props, and a replacement's, with `PartProps`). */
export interface QuoteChipProps {
  /** The quote: its text (at most 2,000 characters), `shortened` when the chat cut it, and the page it came from. */
  quote: QuoteInput;
  /** Remove it from the message (a pending chip). Absent on a sent message's quote. */
  remove?: () => void;
  /** The remove button's accessible name, naming the quote: "Remove quote: Stoneware, 350 ml…". */
  removeLabel: string;
  /** The "shortened" mark in the page's language, when `quote.shortened`. */
  shortenedLabel?: string;
}

/** Options of `useQuoteChip`. */
export interface UseQuoteChipOptions {
  /** The quote. */
  quote: QuoteInput;
  /** Remove it (a pending chip); absent on a sent message's quote. */
  remove?: () => void;
}

/** One chip's props, worded in the page's language: what the built-in chip reads and `components.QuoteChip` gets. */
export function useQuoteChip({ quote, remove }: UseQuoteChipOptions): QuoteChipProps {
  const { t } = useChatContext();
  return {
    quote,
    remove,
    removeLabel: t("quote.remove", { quote: quoteExcerpt(quote.text) }),
    shortenedLabel: quote.shortened ? t("quote.shortened") : undefined,
  };
}

/** Options of `useQuotes`: a list's quotes and, for the composer's, its controls. */
export interface UseQuotesOptions {
  /** The quotes in order; the composer's carry an `id`. */
  quotes: readonly (QuoteInput & { id?: string })[];
  /** Remove a pending quote by id; absent on a sent message's list. */
  remove?: (id: string) => void;
  /** Why the last quote was not added (the composer's list), or null. Default null. */
  notice?: string | null;
  /** The live region's text (the composer's list). Default "". */
  announcement?: string;
}

/** A list's props (`ChatQuotesProps`): what the built-in list reads and `components.Quotes` gets. */
export function useQuotes({ quotes, remove, notice = null, announcement = "" }: UseQuotesOptions): ChatQuotesProps {
  const { t } = useChatContext();
  return { quotes, remove, sent: !remove, label: t("quote.list"), notice, announcement };
}
