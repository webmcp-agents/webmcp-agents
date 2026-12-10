/**
 * Quotes as chips (R-SEL-4, R-SEL-5, R-SEL-11): each pending quote above the message box with a remove button named
 * for the quote it removes, marked when it was shortened; the same chip, without the button, on a sent message. The
 * list has a polite live region that says a quote was added or removed, once. `components.QuoteChip` replaces one chip.
 */
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import type { QuoteInput } from "../types";
import { Icon } from "./icons";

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

/** How much of a quote names its remove button. */
const EXCERPT = 40;

/** The start of a quote, on one line, for its remove button's name. */
export function quoteExcerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT).trimEnd()}…` : line;
}

/** One quote: the built-in chip, or the app's `components.QuoteChip`. */
export function QuoteChip({ quote, remove }: { quote: QuoteInput; remove?: () => void }) {
  const ctx = useChatContext();
  const part = usePart();
  const { t } = ctx;
  const removeLabel = t("quote.remove", { quote: quoteExcerpt(quote.text) });
  const shortenedLabel = quote.shortened ? t("quote.shortened") : undefined;
  const Custom = ctx.components.QuoteChip;
  if (Custom)
    return (
      <Custom
        {...slotProps(ctx, "quoteChip", "wa-chat__quote")}
        quote={quote}
        remove={remove}
        removeLabel={removeLabel}
        shortenedLabel={shortenedLabel}
      />
    );
  return (
    <li {...part("quoteChip", "wa-chat__quote")} data-shortened={quote.shortened || undefined} data-sent={!remove || undefined}>
      <span {...part("quoteText", "wa-chat__quote-text")} dir="auto">
        {quote.text}
      </span>
      {shortenedLabel && <span {...part("quoteShortened", "wa-chat__quote-shortened")}>{shortenedLabel}</span>}
      {remove && (
        <button
          type="button"
          {...part("quoteRemove", "wa-chat__quote-remove")}
          aria-label={removeLabel}
          title={removeLabel}
          onClick={remove}
        >
          <Icon name="close" />
        </button>
      )}
    </li>
  );
}

/** What the composer's chip list takes (the `useTextSelection` controls it needs). */
export interface QuoteChipsProps {
  /** The pending quotes, in order. */
  quotes: readonly (QuoteInput & { id: string })[];
  /** Remove one by id. */
  remove(id: string): void;
  /** Why the last quote was not added (the limit, a duplicate), or null. Shown under the chips. */
  notice: string | null;
  /** The live region's text (`useTextSelection().announcement`). */
  announcement: string;
}

/**
 * The composer's quotes: a labelled list of chips (nothing when there are none), the limit note, and the live region
 * (always rendered, so its first announcement is read).
 */
export function QuoteChips({ quotes, remove, notice, announcement }: QuoteChipsProps) {
  const ctx = useChatContext();
  const part = usePart();
  return (
    <>
      {quotes.length > 0 && (
        <ul {...part("quotes", "wa-chat__quotes")} aria-label={ctx.t("quote.list")}>
          {quotes.map((q) => (
            <QuoteChip key={q.id} quote={q} remove={() => remove(q.id)} />
          ))}
        </ul>
      )}
      {notice && <p {...part("quoteNotice", "wa-chat__quote-notice")}>{notice}</p>}
      <span {...part("announcer")} role="status" aria-live="polite" style={SR_ONLY}>
        {announcement}
      </span>
    </>
  );
}

/** A sent message's quotes, above its text (R-SEL-5): the same chips, without remove buttons. */
export function SentQuotes({ quotes }: { quotes: readonly QuoteInput[] }) {
  const ctx = useChatContext();
  const part = usePart();
  if (!quotes.length) return null;
  return (
    <ul {...part("quotes", "wa-chat__quotes")} data-sent="" aria-label={ctx.t("quote.list")}>
      {quotes.map((q, i) => (
        // a sent message's quotes never change order: the index is a stable key
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <QuoteChip key={i} quote={q} />
      ))}
    </ul>
  );
}
