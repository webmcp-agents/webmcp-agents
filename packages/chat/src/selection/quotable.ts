/**
 * What may be quoted (R-SEL-6, D16): text the person can see, outside sensitive controls (`isSensitiveControl`, the
 * selector the cursor masks with), outside library UI (`[data-web-agents-ui]`: the chat, the devtools) and outside any
 * region the app marked `data-agent-no-quote`. Each check climbs through shadow roots to their hosts, so a marked host
 * covers its shadow tree too.
 */
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import { isSensitiveControl } from "@webmcp-agents/core/redact";

/** The attribute an app puts on a region whose text must never be quoted (its whole subtree). */
export const NO_QUOTE_ATTR = "data-agent-no-quote";

const EXCLUDED = `[${UI_HOST_ATTR}], [${NO_QUOTE_ATTR}]`;

/** Elements whose text nodes are not page text (a textarea's child is its default value, not what it shows). */
const NOT_TEXT = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "OPTION", "TITLE"]);

/** The element itself, then each shadow host above it. */
function* levels(el: Element): Generator<Element> {
  for (let at: Element | null = el; at; ) {
    yield at;
    const root = at.getRootNode();
    at = root instanceof ShadowRoot ? root.host : null;
  }
}

/** True when `node` (or an element above it, across shadow roots) must never be quoted. */
export function isExcluded(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement;
  if (!el) return false;
  for (const at of levels(el)) {
    if (isSensitiveControl(at) || at.closest(EXCLUDED)) return true;
  }
  return false;
}

/** True when `el` sits inside library UI (the chat, the devtools), across shadow roots. */
export function inLibraryUI(el: Element): boolean {
  for (const at of levels(el)) if (at.closest(`[${UI_HOST_ATTR}]`)) return true;
  return false;
}

/** One quotable stretch of a text node. */
export interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

/** What a range holds that may be quoted. */
export interface QuotableText {
  /** The text, whitespace tidied (runs of spaces collapsed, ends trimmed); `""` when nothing quotable is selected. */
  text: string;
  /** The text nodes it came from, for the highlight. */
  segments: TextSegment[];
  /** Some selected text was left out (a sensitive control, library UI, an opted-out region). */
  partial: boolean;
}

/** A text node the person sees: not inside `<script>`, a textarea's default value, or a hidden subtree. */
function rendered(node: Text): boolean {
  const parent = node.parentElement;
  if (!parent || NOT_TEXT.has(parent.tagName)) return false;
  if (unselectable(parent)) return false;
  return parent.checkVisibility ? parent.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions) : true;
}

/**
 * Text under `user-select: none` is never part of a selection: the browser neither highlights nor copies it. A triple
 * click can run the range into the form after a paragraph, past a label styled that way ("Quantity"); the quote
 * leaves it out as the browser does. The nearest ancestor with a value other than `auto` decides.
 */
function unselectable(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const style = getComputedStyle(at);
    const value = style.userSelect || (style as CSSStyleDeclaration & { webkitUserSelect?: string }).webkitUserSelect || "auto";
    if (value !== "auto") return value === "none";
  }
  return false;
}

/** The nearest ancestor laid out as a block: a change of block between two text nodes is a line break in the quote. */
function blockOf(node: Node, cache: Map<Element, boolean>): Element | null {
  for (let el = node.parentElement; el; el = el.parentElement) {
    let block = cache.get(el);
    if (block === undefined) {
      const display = getComputedStyle(el).display;
      block = !display.startsWith("inline") && display !== "contents" && display !== "none";
      cache.set(el, block);
    }
    if (block) return el;
  }
  return null;
}

/** Spaces collapsed within lines, at most one blank line, ends trimmed. */
export function tidy(text: string): string {
  return text
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The quotable text of `range`: its text nodes in document order, minus excluded and unseen ones, cut at the range's
 * ends. A selection across a boundary keeps the quotable side only (R-SEL-6). Never throws.
 */
export function quotableText(range: Range): QuotableText {
  const empty: QuotableText = { text: "", segments: [], partial: false };
  if (range.collapsed) return empty;
  const root = range.commonAncestorContainer;
  const doc = root.ownerDocument ?? document;
  const segments: TextSegment[] = [];
  let partial = false;
  let out = "";
  let lastBlock: Element | null = null;
  const blocks = new Map<Element, boolean>();
  const visit = (node: Text) => {
    if (!range.intersectsNode(node)) return;
    if (isExcluded(node)) {
      if (node.data.trim()) partial = true;
      return;
    }
    if (!rendered(node)) return;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.data.length;
    if (end <= start) return;
    const block = blockOf(node, blocks);
    if (out && block !== lastBlock) out += "\n";
    lastBlock = block;
    out += node.data.slice(start, end);
    segments.push({ node, start, end });
  };
  if (root.nodeType === Node.TEXT_NODE) visit(root as Text);
  else {
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) visit(n as Text);
  }
  const text = tidy(out);
  return text ? { text, segments, partial } : { ...empty, partial };
}
