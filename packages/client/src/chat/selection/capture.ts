/**
 * Reading what the person selected (D16): the focused plain text field's selection (`selectionStart` /
 * `selectionEnd`), else the document's, through `getComposedRanges` where the selection sits in an open shadow root,
 * `getRangeAt(0)` otherwise. Only quotable text counts (`quotableText`). React-free; never throws.
 */
import { inLibraryUI, isExcluded, quotableText, tidy } from "./quotable";

/** A selection worth offering to quote. */
export interface Captured {
  /** The quotable text, tidied, not yet cut to the limit. */
  text: string;
  /** Where the selection ends on screen (the last line's box, or the field's box): the button goes there. */
  rect: DOMRect;
  /** Ranges for the highlight (none for a text field: its value is not in the DOM tree). */
  ranges: Range[];
  /** Where the selection lives, to read `rect` again on scroll: the range, or the field. */
  anchor: Range | HTMLInputElement | HTMLTextAreaElement;
}

/** Input types whose selection a script can read (the others answer `null`). */
const TEXT_INPUTS = new Set(["text", "search", "url", "tel", "email", ""]);

/** The focused element, through open shadow roots. */
function deepActive(doc: Document): Element | null {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** The selected text of a focused plain input or textarea, or null. */
function fieldSelection(doc: Document): Captured | null {
  const el = deepActive(doc);
  const field = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_INPUTS.has(el.type.toLowerCase())) ? el : null;
  // the chat's own message box (library UI) never stands for the selection: with focus there, the page's selection is
  // still the one to read (a selection made by script or assistive technology leaves the focus where it was)
  if (!field || inLibraryUI(field)) return null;
  // a sensitive field (password, card number, `data-agent-sensitive`), library UI, an opted-out region: never quotable
  if (isExcluded(field)) return { text: "", rect: field.getBoundingClientRect(), ranges: [], anchor: field };
  const start = field.selectionStart;
  const end = field.selectionEnd;
  if (start === null || end === null || end <= start) return null;
  const text = tidy(field.value.slice(start, end));
  return { text, rect: field.getBoundingClientRect(), ranges: [], anchor: field };
}

/**
 * The selection as a live `Range`. Inside an open shadow root the document's range is retargeted to the host, so the
 * roots the last pointer or key event passed through are handed to `getComposedRanges`; a composed range whose ends
 * sit in two different trees cannot be one `Range`, and falls back to the document's.
 */
function selectionRange(sel: Selection, roots: readonly ShadowRoot[]): Range | null {
  const composed = (sel as Selection & { getComposedRanges?: (...args: unknown[]) => StaticRange[] }).getComposedRanges;
  if (roots.length && typeof composed === "function") {
    let ranges: StaticRange[] | undefined;
    try {
      ranges = composed.call(sel, { shadowRoots: [...roots] });
    } catch {
      try {
        ranges = composed.call(sel, ...roots); // the first shipped signature took the roots as arguments
      } catch {
        ranges = undefined;
      }
    }
    const s = ranges?.[0];
    if (s && !s.collapsed && s.startContainer.getRootNode() === s.endContainer.getRootNode()) {
      try {
        const r = (s.startContainer.ownerDocument ?? document).createRange();
        r.setStart(s.startContainer, s.startOffset);
        r.setEnd(s.endContainer, s.endOffset);
        return r;
      } catch {
        // a boundary that moved since: use the document's range
      }
    }
  }
  return sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
}

/** The box of the selection's last line (the last client rect with a size), or the range's own box. */
export function endRect(anchor: Captured["anchor"]): DOMRect {
  if (!(anchor instanceof Range)) return anchor.getBoundingClientRect();
  const rects = [...anchor.getClientRects()].filter((r) => r.width > 0 || r.height > 0);
  return rects.at(-1) ?? anchor.getBoundingClientRect();
}

/** One live range per quotable stretch: the highlight then never marks text the quote left out. */
function segmentRanges(doc: Document, segments: ReturnType<typeof quotableText>["segments"]): Range[] {
  return segments.map(({ node, start, end }) => {
    const r = doc.createRange();
    r.setStart(node, start);
    r.setEnd(node, end);
    return r;
  });
}

/**
 * What is selected now, when it is quotable: `null` for no selection, a collapsed one, whitespace or an image only, a
 * sensitive field, library UI or an opted-out region. `roots`: open shadow roots the last pointer or key event passed
 * through (`composedPath()`).
 */
export function readSelection(doc: Document = document, roots: readonly ShadowRoot[] = []): Captured | null {
  try {
    const field = fieldSelection(doc);
    if (field) return field.text ? field : null;
    const sel = doc.getSelection();
    // inside a shadow root the document's selection can read collapsed (retargeted to the host): ask the roots first
    if (!sel || (sel.isCollapsed && !roots.length)) return null;
    const range = selectionRange(sel, roots);
    if (!range || range.collapsed) return null;
    const { text, segments, partial } = quotableText(range);
    if (!text) return null;
    const ranges = partial ? segmentRanges(doc, segments) : [range];
    const anchor = partial ? (ranges.at(-1) ?? range) : range;
    return { text, rect: endRect(anchor), ranges, anchor };
  } catch {
    return null;
  }
}

/** The open shadow roots an event passed through, innermost first. */
export function shadowRootsOf(e: Event): ShadowRoot[] {
  try {
    return e.composedPath().filter((n): n is ShadowRoot => n instanceof ShadowRoot);
  } catch {
    return [];
  }
}
