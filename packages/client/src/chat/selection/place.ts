/** Where the quote button goes for an offer (D17, R-SEL-8). `placeQuoteButton` is pure. */
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import type { QuoteOffer } from "./types";

/** Space between the selection and the button, and between the button and the viewport's edges. */
const GAP = 6;
const EDGE = 8;
/** On touch, the button clears the selection handles that hang below the last line. */
const TOUCH_DROP = 28;

/** A box in viewport pixels. */
export interface PlaceRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Where the button goes: its top-left corner; `hidden` when every place would cover a box it must avoid. */
export interface QuoteButtonPlace {
  x: number;
  y: number;
  hidden?: true;
}

const overlaps = (a: PlaceRect, b: PlaceRect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * The button's top-left corner, in viewport pixels, for a button of `size`, always inside the viewport:
 *
 * - with a pointer, just after the selection's end (to its right, or its left in right-to-left text); then the other
 *   side, below, and above it (below the fold, a place moves above the line);
 * - on touch, centred below the last line, clear of the handles, and never above it: iOS and Android draw their own
 *   selection menu there. With no room below, it is pinned to the viewport's bottom edge, moved sideways off the
 *   selection's end when it would cover it.
 *
 * `avoid`: boxes the button must never cover (the chat's own UI: its panel, with the microphone and voice controls, and
 * any other `[data-web-agents-ui]` host); the first candidate that covers none wins, and with no free place it is
 * `hidden`. `viewport` defaults to the window's.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function placeQuoteButton(
  offer: QuoteOffer,
  size: { width: number; height: number },
  viewport: { width: number; height: number } = { width: window.innerWidth, height: window.innerHeight },
  avoid: readonly PlaceRect[] = [],
): QuoteButtonPlace {
  const { rect } = offer;
  const maxX = viewport.width - size.width - EDGE;
  const maxY = viewport.height - size.height - EDGE;
  const clamp = (v: number, max: number) => Math.round(Math.min(Math.max(v, EDGE), Math.max(EDGE, max)));
  const at = (x: number, y: number) => ({ x: clamp(x, maxX), y: clamp(y, maxY) });
  const box = (c: { x: number; y: number }): PlaceRect => ({ left: c.x, top: c.y, right: c.x + size.width, bottom: c.y + size.height });
  const centred = (rect.left + rect.right) / 2 - size.width / 2;

  let candidates: { x: number; y: number }[];
  if (offer.touch) {
    const y = rect.bottom + TOUCH_DROP;
    if (y <= maxY) candidates = [at(centred, y)];
    else {
      // no room below: the bottom edge, off the selection's end (its line and handles) when it would cover them
      const end: PlaceRect = { ...rect, bottom: rect.bottom + TOUCH_DROP };
      candidates = [at(centred, maxY), at(rect.right + GAP, maxY), at(rect.left - GAP - size.width, maxY)];
      const clear = candidates.filter((c) => !overlaps(box(c), end));
      if (clear.length) candidates = clear;
    }
  } else {
    // below the fold: above the line instead
    const fit = (x: number, y: number) => at(x, y + size.height > viewport.height - EDGE ? rect.top - GAP - size.height : y);
    const after = (rtl: boolean) => fit(rtl ? rect.left - GAP - size.width : rect.right + GAP, rect.bottom - size.height / 2);
    candidates = [after(offer.rtl), after(!offer.rtl), fit(centred, rect.bottom + GAP), at(centred, rect.top - GAP - size.height)];
  }
  const free = candidates.find((c) => !avoid.some((b) => overlaps(box(c), b)));
  return free ?? { ...candidates[0]!, hidden: true };
}

/**
 * The boxes of the chat's own UI and any other library UI on the page (`[data-web-agents-ui]` hosts and, inside them,
 * the open panel), for `avoid`. Skips `except` (the quote button) and the hosts that contain it (its box is the
 * button's own host, not something to keep off), and anything with no size.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function libraryUIRects(doc: Document, except?: Element | null): PlaceRect[] {
  const rects: PlaceRect[] = [];
  for (const el of doc.querySelectorAll(`[${UI_HOST_ATTR}]`)) {
    if (except && (el === except || el.contains(except))) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rects.push({ top: r.top, right: r.right, bottom: r.bottom, left: r.left });
  }
  return rects;
}
