/**
 * The quote button's logic (design D7): the handlers that keep the page's selection through a press, the placement
 * (measured, then kept inside the viewport and off library UI), and the top layer through `popover="manual"` where the
 * browser has it. `QuoteButton` renders what this returns; `components.QuoteButton` gets `offer`, `quote`, `label`
 * and `holdProps`.
 */
import { type CSSProperties, type MouseEvent, type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useChatContext } from "../customize/context";
import { libraryUIRects, type PlaceRect, placeQuoteButton } from "../selection/place";
import type { QuoteOffer } from "../selection/types";

/** Handlers that keep the page's selection and focus through a press: spread them on the quote button. */
export interface HoldSelectionProps {
  onPointerDown(e: PointerEvent<HTMLElement>): void;
  onMouseDown(e: MouseEvent<HTMLElement>): void;
}

/** The default handlers: a press neither moves focus nor collapses the selection. */
export const holdSelectionProps: HoldSelectionProps = {
  onPointerDown: (e) => e.preventDefault(),
  onMouseDown: (e) => e.preventDefault(),
};

/** Whether the browser has the Popover API (the button then sits in the top layer). */
const hasPopover = (): boolean => typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;

/** Options of `useQuoteButton`: what `<AgentChat>` hands the quote button. */
export interface UseQuoteButtonOptions {
  /** The selection the button is offered for, or null (no button). */
  offer: QuoteOffer | null;
  /** Boxes inside the chat's own host the button must never cover (the open panel, the launcher), read when placed. */
  avoid?: () => readonly PlaceRect[];
}

/** What `useQuoteButton` returns: what the built-in button's markup reads. */
export interface QuoteButtonState {
  /** The button's element: measured to place it, and shown in the top layer. */
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** The button's label and accessible name ("Quote in chat"). */
  label: string;
  /** The browser has the Popover API: render with `popover="manual"`. */
  popover: boolean;
  /**
   * Where the button sits: `position: fixed` at the placed point, hidden until measured and when every place would
   * cover the panel. Inline, so an unstyled chat still floats it (and the UA popover margins do not move it).
   */
  style: CSSProperties;
  /** Spread on the button, or the press drops the selection before `quote` reads it. */
  holdProps: HoldSelectionProps;
}

/** The quote button's placement and hold handlers. `offer` null: nothing is placed (the button is not rendered). */
export function useQuoteButton({ offer, avoid }: UseQuoteButtonOptions): QuoteButtonState {
  const { t } = useChatContext();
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

  const style: CSSProperties = {
    position: "fixed",
    inset: "auto",
    margin: 0,
    left: at?.x ?? offer?.rect.right,
    top: at?.y ?? offer?.rect.bottom,
    visibility: at && !at.hidden ? undefined : "hidden",
    ...(!popover && { zIndex: "var(--wa-chat-z, 2147483000)" }),
  };
  return { buttonRef: ref, label: t("quote.button"), popover, style, holdProps: holdSelectionProps };
}
