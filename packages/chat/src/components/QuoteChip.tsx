/**
 * Quotes as chips (R-SEL-4, R-SEL-5, R-SEL-11): each pending quote above the message box with a remove button named
 * for the quote it removes, marked when it was shortened; the same chip, without the button, on a sent message. The
 * list has a polite live region that says a quote was added or removed, once. `components.QuoteChip` replaces one chip,
 * `components.Quotes` a whole list. Markup only: the logic is `hooks/use-quote-chip.ts` (design D7).
 */
import type { ReactNode } from "react";
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import { warnDeprecated } from "../dev";
import type { ChatQuotesProps } from "../customize/types";
import { type QuoteChipProps, useQuoteChip, useQuotes } from "../hooks/use-quote-chip";
import { badgeVariants } from "../primitives/badge";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import type { TextSelectionControls } from "../selection/use-text-selection";
import type { QuoteInput } from "../types";
import { Icon } from "./icons";

export type { QuoteChipProps } from "../hooks/use-quote-chip";
export { quoteExcerpt } from "../hooks/use-quote-chip";

/** One quote: the built-in chip, or the app's `components.QuoteChip`. */
export function QuoteChip({ quote, remove }: { quote: QuoteInput; remove?: () => void }) {
  const ctx = useChatContext();
  const props = useQuoteChip({ quote, remove });
  const Custom = ctx.components.QuoteChip;
  if (Custom) return <Custom {...slotProps(ctx, "quoteChip", "wa-chat__quote")} {...props} />;
  return <QuoteChipView {...props} />;
}

/**
 * The built-in chip, markup only: a badge-like row with the quote's text (its own direction, `dir="auto"`, cut to three
 * lines with an ellipsis), the "shortened" mark, and a 32 px remove button (44 px under a coarse pointer) with its name
 * as tooltip.
 */
export function QuoteChipView({ quote, remove, removeLabel, shortenedLabel }: QuoteChipProps) {
  const part = usePart();
  const chip = part("quoteChip", "wa-chat__quote");
  const text = part("quoteText", "wa-chat__quote-text");
  const shortened = part("quoteShortened", "wa-chat__quote-shortened");
  const removeButton = part("quoteRemove", "wa-chat__quote-remove");
  const tooltip = part("tooltip");
  return (
    <li
      {...chip}
      className={cn(
        badgeVariants({ variant: "secondary" }),
        "wa:flex wa:h-auto wa:w-full wa:items-start wa:justify-start wa:gap-xs wa:overflow-visible wa:rounded-control wa:border-0 wa:border-s-(length:--wa-chat--size-accent-border) wa:border-s-quote-highlight wa:px-sm wa:py-xs wa:text-small wa:font-normal wa:whitespace-normal wa:text-foreground",
        chip.className,
      )}
      data-shortened={quote.shortened || undefined}
      data-sent={!remove || undefined}
    >
      <span
        {...text}
        className={cn("wa:min-w-0 wa:flex-1 wa:self-center wa:line-clamp-3 wa:whitespace-pre-line wa:wrap-anywhere", text.className)}
        dir="auto"
      >
        {quote.text}
      </span>
      {shortenedLabel && (
        <span {...shortened} className={cn("wa:flex-none wa:self-center wa:text-xs wa:text-muted-foreground", shortened.className)}>
          {shortenedLabel}
        </span>
      )}
      {remove && (
        <TooltipTrigger>
          <Button
            {...removeButton}
            className={cn("wa:size-control-md wa:flex-none wa:rounded-pill wa:pointer-coarse:size-target-coarse", removeButton.className)}
            variant="ghost"
            size="icon"
            aria-label={removeLabel}
            onPress={remove}
          >
            <Icon name="close" />
          </Button>
          <Tooltip {...tooltip}>{removeLabel}</Tooltip>
        </TooltipTrigger>
      )}
    </li>
  );
}

/** The quoting controls the composer's chips read: what `useTextSelection()` returns fits. */
export type QuotingControls = Pick<TextSelectionControls, "quotes" | "remove" | "notice" | "announcement">;

/** What a chip list takes: the composer's quoting controls, or a sent message's quotes with `sent`. */
export interface QuoteChipsProps {
  /**
   * The composer's quoting controls (`useTextSelection()`): its pending chips with their remove buttons, the refused
   * quote's note and the live region, as in the built-in composer.
   */
  quoting?: QuotingControls;
  /** A sent message's quotes (with `sent`): shown without remove buttons. */
  quotes?: readonly (QuoteInput & { id?: string })[];
  /** The quotes were sent with a message: no remove buttons, no note, no live region; nothing when there are none. */
  sent?: boolean;
  /**
   * Remove one by id.
   *
   * @deprecated Pass the controls as one object: `quoting={useTextSelection(…)}`.
   */
  remove?: (id: string) => void;
  /**
   * Why the last quote was not added.
   *
   * @deprecated Pass the controls as one object: `quoting={useTextSelection(…)}`.
   */
  notice?: string | null;
  /**
   * The live region's text.
   *
   * @deprecated Pass the controls as one object: `quoting={useTextSelection(…)}`.
   */
  announcement?: string;
}

/**
 * Quotes as chips: the composer's pending ones from `quoting` (a labelled list, nothing when there are none, the limit
 * note, and the live region, always rendered so its first announcement is read), or a sent message's with `quotes`
 * and `sent`. `components.Quotes` replaces the list.
 *
 * @example
 * <QuoteChips quoting={quoting} />                        // the composer
 * <QuoteChips quotes={message.quotes} sent />             // a sent message
 */
export function QuoteChips({ quoting, quotes, sent, remove, notice, announcement }: QuoteChipsProps) {
  const legacy = !quoting && !sent;
  if (legacy) {
    warnDeprecated({
      api: "<QuoteChips quotes remove notice announcement>",
      use: "pass the controls as one object, <QuoteChips quoting={useTextSelection(…)} /> (and <QuoteChips quotes sent /> for a sent message)",
      anchor: "quote-controls",
    });
  }
  const list = useQuotes(
    quoting
      ? { quotes: quoting.quotes, remove: quoting.remove, notice: quoting.notice, announcement: quoting.announcement }
      : sent
        ? { quotes: quotes ?? [] }
        : { quotes: quotes ?? [], remove, notice, announcement },
  );
  if (sent && !list.quotes.length) return null;
  return <Quotes {...list} />;
}

/**
 * A sent message's quotes.
 *
 * @deprecated `<QuoteChips quotes={…} sent />`.
 */
export function SentQuotes({ quotes }: { quotes: readonly QuoteInput[] }) {
  warnDeprecated({ api: "SentQuotes", use: "render <QuoteChips quotes={…} sent />", anchor: "sent-quotes" });
  return <QuoteChips quotes={quotes} sent />;
}

/**
 * A list's slot (design D8): the app's `components.Quotes` with the list's props and the built-in chips as `children`,
 * else the built-in `QuotesView`.
 */
function Quotes(props: ChatQuotesProps) {
  const ctx = useChatContext();
  const { quotes, remove } = props;
  const chips = quotes.map((q, i) => {
    const id = q.id;
    // a sent message's quotes never change order: the index is a stable key there
    return <QuoteChip key={id ?? i} quote={q} remove={remove && id !== undefined ? () => remove(id) : undefined} />;
  });
  const Custom = ctx.components.Quotes;
  if (Custom) return <Custom {...slotProps(ctx, "quotes", "wa-chat__quotes", chips)} {...props} />;
  return <QuotesView {...props}>{chips}</QuotesView>;
}

/**
 * The built-in list, markup only: the chips in a labelled list (none while empty), then, for the composer's list, the
 * refused-quote note and the live region.
 */
export function QuotesView({ quotes, sent, label, notice, announcement, children }: ChatQuotesProps & { children: ReactNode }) {
  const part = usePart();
  const list = part("quotes", "wa-chat__quotes");
  const note = part("quoteNotice", "wa-chat__quote-notice");
  return (
    <>
      {quotes.length > 0 && (
        <ul
          {...list}
          className={cn("wa:m-0 wa:flex wa:list-none wa:flex-col wa:gap-xs wa:p-0", sent ? "wa:mb-xs" : "wa:mb-sm", list.className)}
          data-sent={sent ? "" : undefined}
          aria-label={label}
        >
          {children}
        </ul>
      )}
      {!sent && notice && (
        <p {...note} className={cn("wa:m-0 wa:mb-xs wa:text-xs wa:text-muted-foreground", note.className)}>
          {notice}
        </p>
      )}
      {!sent && (
        <span {...part("announcer")} role="status" aria-live="polite" style={SR_ONLY}>
          {announcement}
        </span>
      )}
    </>
  );
}
