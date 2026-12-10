/**
 * The quote button (D17, R-SEL-2, R-SEL-8, R-SEL-11): one named button at the end of the person's selection, in the
 * chat's own host (`data-web-agents-ui`, so pressing it never yields the cursor nor cancels a waiting confirmation),
 * in the top layer through `popover="manual"` where the browser has it, `position: fixed` above the page otherwise.
 * Its press keeps the page's selection and focus (`pointerdown` / `mousedown` prevented) until it quotes.
 * `components.QuoteButton` replaces it.
 */
import { type CSSProperties, type MouseEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { slotProps, useChatContext, usePart } from "../customize/context";
import { libraryUIRects, type PlaceRect, placeQuoteButton } from "../selection/place";
import type { QuoteOffer } from "../selection/types";
import { Icon } from "./icons";

/** Handlers that keep the page's selection and focus through a press: spread them on the quote button. */
export interface HoldSelectionProps {
  onPointerDown(e: PointerEvent<HTMLElement>): void;
  onMouseDown(e: MouseEvent<HTMLElement>): void;
}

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

/** The default handlers: a press neither moves focus nor collapses the selection. */
const holdProps: HoldSelectionProps = {
  onPointerDown: (e) => e.preventDefault(),
  onMouseDown: (e) => e.preventDefault(),
};

/** Whether the browser has the Popover API (the button then sits in the top layer). */
const hasPopover = (): boolean => typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;

/** The built-in quote button, or the app's `components.QuoteButton`. Renders nothing without an offer. */
export function QuoteButton({
  offer,
  quote,
  avoid,
}: {
  offer: QuoteOffer | null;
  quote(): void;
  /**
   * Boxes inside the chat's own host the button must never cover, read when it is placed: the open panel (its
   * microphone, voice control) and the launcher. Other `[data-web-agents-ui]` hosts are always avoided.
   */
  avoid?: () => readonly PlaceRect[];
}) {
  const ctx = useChatContext();
  const part = usePart();
  const ref = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; hidden?: true } | null>(null);
  const popover = hasPopover();
  // read when placing, not a dependency: a new function each render must not re-place the button (and loop)
  const avoidRef = useRef(avoid);
  avoidRef.current = avoid;

  // measure, then place inside the viewport; shown in the top layer once placed
  useLayoutEffect(() => {
    const el = ref.current;
    if (!offer || !el) {
      setAt(null);
      return;
    }
    // never over library UI: the chat's panel and launcher (`avoid`), and any other host (the devtools)
    const avoid = [...(avoidRef.current?.() ?? []), ...libraryUIRects(el.ownerDocument, el)];
    setAt(placeQuoteButton(offer, { width: el.offsetWidth, height: el.offsetHeight }, undefined, avoid));
    if (popover && !el.matches(":popover-open")) {
      try {
        el.showPopover();
      } catch {
        // already shown, or detached mid-render: the fixed position still holds
      }
    }
  }, [offer, popover]);

  if (!offer) return null;
  const label = ctx.t("quote.button");
  const Custom = ctx.components.QuoteButton;
  if (Custom)
    return (
      <Custom {...slotProps(ctx, "quoteButton", "wa-chat__quote-button")} offer={offer} quote={quote} label={label} holdProps={holdProps} />
    );

  // inline, so an unstyled chat still floats the button where it belongs (and the UA popover margins do not move it)
  const style: CSSProperties = {
    position: "fixed",
    inset: "auto",
    margin: 0,
    left: at?.x ?? offer.rect.right,
    top: at?.y ?? offer.rect.bottom,
    // hidden until measured, and when every place would cover the panel
    visibility: at && !at.hidden ? undefined : "hidden",
    ...(!popover && { zIndex: "var(--wa-chat-z, 2147483000)" }),
  };
  return (
    <button
      ref={ref}
      type="button"
      {...part("quoteButton", "wa-chat__quote-button", style)}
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
