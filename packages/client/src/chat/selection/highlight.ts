/**
 * The quoted passages stay marked on the page while their chips exist (D18, R-SEL-9): a CSS Custom Highlight named
 * `wa-quote`, styled by `::highlight(wa-quote)`. Where the browser has no `CSS.highlights`, nothing happens and nothing
 * throws. A passage removed from the page leaves its live range collapsed: it simply marks nothing.
 */

/**
 * The highlight's name: the stylesheet's `::highlight(wa-quote)` rule.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const QUOTE_HIGHLIGHT = "wa-quote";

interface HighlightRegistryLike {
  set(name: string, highlight: unknown): unknown;
  delete(name: string): unknown;
}

/** The page's highlight registry and the `Highlight` constructor, when both exist. */
function api(): { registry: HighlightRegistryLike; Highlight: new (...ranges: AbstractRange[]) => unknown } | null {
  if (typeof CSS === "undefined" || typeof globalThis.Highlight !== "function") return null;
  const registry = (CSS as unknown as { highlights?: HighlightRegistryLike }).highlights;
  return registry ? { registry, Highlight: globalThis.Highlight as unknown as new (...ranges: AbstractRange[]) => unknown } : null;
}

/**
 * Mark `ranges` (every pending quote's) as the `wa-quote` highlight, replacing what it marked; no ranges clears it.
 * Ranges whose text left the page are skipped. Never throws.
 */
export function setQuoteHighlight(ranges: readonly Range[]): void {
  const a = api();
  if (!a) return;
  try {
    const live = ranges.filter((r) => r.startContainer.isConnected && r.endContainer.isConnected && !r.collapsed);
    if (live.length) a.registry.set(QUOTE_HIGHLIGHT, new a.Highlight(...live));
    else a.registry.delete(QUOTE_HIGHLIGHT);
  } catch {
    // a browser with a partial implementation: quoting works without the mark
  }
}

/** Remove the `wa-quote` highlight. Never throws. */
export function clearQuoteHighlight(): void {
  setQuoteHighlight([]);
}
