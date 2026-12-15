/**
 * The selection listeners (D16, D17, R-SEL-1 to 3, R-SEL-8): `selectionchange`, `pointerdown` / `pointerup`, `keyup`,
 * `scroll` and `resize` on the document, plus the shortcut's `keydown`, added by `watchSelection` and removed by its
 * `stop`. The chat starts it only while `textSelection` is on and the panel is open, so otherwise there is no listener
 * at all. React-free.
 */
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import { type Captured, endRect, readSelection, shadowRootsOf } from "./capture";
import { matchesShortcut, type Shortcut } from "./shortcut";
import type { QuoteOffer } from "./types";

/** On touch, the button waits until the selection has not changed for this long (the person stopped dragging a handle). */
export const TOUCH_SETTLE_MS = 400;

/** After a keyboard or scripted change (Shift+arrows, select-all), the selection is read again this much later. */
const SETTLE_MS = 120;

/** What the chat hears from the watcher. */
export interface SelectionWatcherOptions {
  /** Default `document`. */
  doc?: Document;
  /** The parsed shortcut, or null for none. */
  shortcut: Shortcut | null;
  /** Show the button for this offer, or hide it (`null`). */
  onOffer(offer: QuoteOffer | null): void;
  /** The shortcut was pressed with this quotable selection (the key press was swallowed). */
  onShortcut(captured: Captured): void;
}

/** A running watcher. */
export interface SelectionWatcher {
  /** The selection the button stands for now, or null. */
  current(): Captured | null;
  /** Remove every listener and timer. */
  stop(): void;
}

/** True for an event inside library UI (the quote button itself, the chat, the devtools): never a page selection. */
function fromLibraryUI(e: Event): boolean {
  try {
    return e.composedPath().some((n) => n instanceof Element && n.hasAttribute(UI_HOST_ATTR));
  } catch {
    return false;
  }
}

/** The writing direction where the selection ends, so the button sits after its last character. */
function directionOf(anchor: Captured["anchor"]): boolean {
  const node = anchor instanceof Range ? anchor.endContainer : anchor;
  const el = node instanceof Element ? node : node.parentElement;
  try {
    return !!el && getComputedStyle(el).direction === "rtl";
  } catch {
    return false;
  }
}

/** The rect is at least partly inside the viewport. */
function inView(rect: DOMRect, view: Window): boolean {
  return (
    rect.bottom > 0 && rect.right > 0 && rect.top < view.innerHeight && rect.left < view.innerWidth && (rect.width > 0 || rect.height > 0)
  );
}

/** Start listening. The selection already on the page (the chat just opened) is offered at once. */
export function watchSelection(options: SelectionWatcherOptions): SelectionWatcher {
  const doc = options.doc ?? document;
  const view = doc.defaultView ?? window;
  let captured: Captured | null = null;
  let roots: ShadowRoot[] = [];
  let pointerDown = false;
  let touch = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const offer = () => {
    if (stopped) return;
    if (!captured) return options.onOffer(null);
    const rect = endRect(captured.anchor);
    if (!inView(rect, view)) return options.onOffer(null);
    options.onOffer({
      rect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left },
      touch,
      rtl: directionOf(captured.anchor),
    });
  };
  const read = () => {
    timer = undefined;
    captured = readSelection(doc, roots);
    offer();
  };
  const hide = () => {
    captured = null;
    options.onOffer(null);
  };
  const later = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(read, ms);
  };

  // ---------- 1. pointer: a drag hides the button, its end shows it (on touch, once the selection settles) ----------
  const onPointerDown = (e: PointerEvent) => {
    if (fromLibraryUI(e)) return;
    pointerDown = true;
    touch = e.pointerType === "touch";
    roots = shadowRootsOf(e);
    if (timer) clearTimeout(timer);
    timer = undefined;
    hide();
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!pointerDown) return;
    pointerDown = false;
    touch = e.pointerType === "touch";
    const more = shadowRootsOf(e);
    if (more.length) roots = more;
    // the selection is final once the event has finished; on touch, only after the handles stop
    later(touch ? TOUCH_SETTLE_MS : 0);
  };

  // ---------- 2. the selection itself: collapsed hides at once; any other change is read again shortly ----------
  const onSelectionChange = () => {
    if (pointerDown && !touch) return; // dragging with a mouse: read on pointerup
    const sel = doc.getSelection();
    const field = doc.activeElement;
    const fieldHasSelection =
      (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
      field.selectionStart !== null &&
      field.selectionStart !== field.selectionEnd;
    if ((!sel || sel.isCollapsed) && !fieldHasSelection && !roots.length) {
      if (timer) clearTimeout(timer);
      timer = undefined;
      hide();
      return;
    }
    if (touch) {
      // a handle being dragged fires selectionchange continuously: hide until it stops, and forget the old selection,
      // or a scroll mid-drag (the page autoscrolling near an edge) would offer it again at its old end
      hide();
      later(TOUCH_SETTLE_MS);
    } else later(SETTLE_MS);
  };

  // ---------- 3. keyboard: Shift+arrows end on keyup; the shortcut quotes ----------
  const onKeyUp = (e: KeyboardEvent) => {
    if (fromLibraryUI(e) || pointerDown) return;
    touch = false;
    const more = shadowRootsOf(e);
    if (more.length) roots = more;
    later(0);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const shortcut = options.shortcut;
    if (!shortcut || e.repeat || !matchesShortcut(e, shortcut)) return;
    const now = readSelection(doc, roots);
    // nothing quotable selected: the key press goes on to the page untouched
    if (!now) return;
    e.preventDefault();
    e.stopPropagation();
    captured = null;
    options.onOffer(null);
    options.onShortcut(now);
  };

  // ---------- 4. the page moves: the button follows the selection, and leaves with it ----------
  const onMove = () => {
    if (captured) offer();
  };

  const listen = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    doc.addEventListener(type, fn, opts);
    return () => doc.removeEventListener(type, fn, opts);
  };
  const off = [
    listen("pointerdown", onPointerDown, { capture: true, passive: true }),
    listen("pointerup", onPointerUp, { capture: true, passive: true }),
    listen("pointercancel", onPointerUp, { capture: true, passive: true }),
    listen("selectionchange", onSelectionChange),
    listen("keyup", onKeyUp, { capture: true }),
    listen("keydown", onKeyDown, { capture: true }),
    listen("scroll", onMove, { capture: true, passive: true }),
  ];
  view.addEventListener("resize", onMove, { passive: true });
  off.push(() => view.removeEventListener("resize", onMove));

  // opened with text already selected: offer it now (R-SEL-1)
  read();

  return {
    current: () => captured,
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      for (const fn of off) fn();
      captured = null;
    },
  };
}
