/**
 * The quote button (D17, R-SEL-2, R-SEL-8, R-SEL-11): one named button at the end of the person's selection, in the
 * chat's own host (`data-web-agents-ui`, so pressing it never yields the cursor nor cancels a waiting confirmation),
 * in the top layer through `popover="manual"` where the browser has it, `position: fixed` above the page otherwise.
 * Its press keeps the page's selection and focus (`pointerdown` / `mousedown` prevented) until it quotes.
 * `components.QuoteButton` replaces it. Markup only: the logic is `hooks/use-quote-button.ts` (design D7).
 */
import { slotProps, useChatContext, usePart } from "../customize/context";
import { warnDeprecated } from "../dev";
import { type HoldSelectionProps, type QuoteButtonState, useQuoteButton } from "../hooks/use-quote-button";
import { buttonVariants } from "../primitives/button";
import { cn } from "../primitives/cn";
import type { PlaceRect } from "../selection/place";
import type { QuoteOffer } from "../selection/types";
import type { TextSelectionControls } from "../selection/use-text-selection";
import { Icon } from "./icons";

export type { HoldSelectionProps } from "../hooks/use-quote-button";

/** What a quote button gets (the built-in one's props, and a replacement's, with `PartProps`). */
export interface QuoteButtonProps {
  /** Where the selection ends, and whether it was made by touch. Place the button with `placeQuoteButton`. */
  offer: QuoteOffer;
  /** Quote the selection: adds the chip and moves focus to the message box. Call it from the press. */
  quote(): void;
  /** The button's accessible name (and visible text) in the page's language: "Quote in chat". */
  label: string;
  /** Spread on the button, or the press drops the selection before `quote` reads it. */
  holdProps: HoldSelectionProps;
}

/** The quoting controls the quote button reads: what `useTextSelection()` returns fits. */
export type QuoteButtonControls = Pick<TextSelectionControls, "offer" | "quote">;

/** Props of `QuoteButton`. */
export interface QuoteButtonComponentProps {
  /** The quoting controls (`useTextSelection()`): where the selection is offered, and the press that quotes it. */
  quoting?: QuoteButtonControls;
  /**
   * Boxes inside the chat's own host the button must never cover, read when it is placed: the open panel (its
   * microphone, voice control) and the launcher. Other `[data-web-agents-ui]` hosts are always avoided.
   */
  avoid?: () => readonly PlaceRect[];
  /**
   * Where the selection ends.
   *
   * @deprecated Pass the controls as one object: `quoting={useTextSelection(…)}`.
   */
  offer?: QuoteOffer | null;
  /**
   * Quote the selection.
   *
   * @deprecated Pass the controls as one object: `quoting={useTextSelection(…)}`.
   */
  quote?: () => void;
}

/** The built-in quote button, or the app's `components.QuoteButton`. Renders nothing without an offer. */
export function QuoteButton({ quoting, avoid, offer: offerProp, quote: quoteProp }: QuoteButtonComponentProps) {
  if (!quoting) {
    warnDeprecated({
      api: "<QuoteButton offer quote>",
      use: "pass the controls as one object, <QuoteButton quoting={useTextSelection(…)} />",
      anchor: "quote-controls",
    });
  }
  const offer = quoting ? quoting.offer : (offerProp ?? null);
  const quote = quoting?.quote ?? quoteProp ?? noop;
  const ctx = useChatContext();
  const state = useQuoteButton({ offer, avoid });
  if (!offer) return null;
  const Custom = ctx.components.QuoteButton;
  if (Custom)
    return (
      <Custom
        {...slotProps(ctx, "quoteButton", "wa-chat__quote-button")}
        offer={offer}
        quote={quote}
        label={state.label}
        holdProps={state.holdProps}
      />
    );
  return <QuoteButtonView {...state} offer={offer} quote={quote} />;
}

/** Props of `QuoteButtonView`: the hook's state, the offer and the press. */
export type QuoteButtonViewProps = QuoteButtonState & { offer: QuoteOffer; quote(): void };

/**
 * The built-in quote button, markup only: a native button with the `button` primitive's outline look (a native one, so
 * the hold handlers and `popover` act on the element itself), 32 px tall, 44 px under a coarse pointer.
 */
export function QuoteButtonView({ buttonRef, label, popover, style, holdProps, offer, quote }: QuoteButtonViewProps) {
  const part = usePart();
  const button = part("quoteButton", "wa-chat__quote-button", style);
  return (
    <button
      ref={buttonRef}
      type="button"
      {...button}
      className={cn(
        buttonVariants({ variant: "outline", size: "default" }),
        "wa:h-control-md wa:gap-xs wa:rounded-pill wa:px-md wa:text-small wa:shadow-card wa:hover:bg-outline-hover wa:active:bg-outline-pressed wa:focus-visible:focus-ring wa:pointer-coarse:h-11",
        button.className,
      )}
      {...(popover && { popover: "manual" })}
      data-touch={offer.touch || undefined}
      onPointerDown={holdProps.onPointerDown}
      onMouseDown={holdProps.onMouseDown}
      onClick={quote}
    >
      <Icon name="quote" />
      <span>{label}</span>
    </button>
  );
}

const noop = (): void => {};
