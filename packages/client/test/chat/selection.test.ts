import { describe, expect, it } from "vitest";
import { placeQuoteButton } from "../../src/chat/selection/place";
import { tidy } from "../../src/chat/selection/quotable";
import { addQuote, clipQuote, toQuoteInputs } from "../../src/chat/selection/quotes";
import { DEFAULT_QUOTE_SHORTCUT, matchesShortcut, parseShortcut } from "../../src/chat/selection/shortcut";
import type { PendingQuote, QuoteOffer } from "../../src/chat/selection/types";
import { LIMITS } from "@webmcp-agents/core/internal";

const key = (init: Partial<KeyboardEvent>): KeyboardEvent =>
  ({ altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, key: "", code: "", ...init }) as KeyboardEvent;

describe("the shortcut (R-SEL-3)", () => {
  it("defaults to Alt+Shift+Q, matched by the physical key (Alt on macOS changes `key`)", () => {
    const s = parseShortcut(DEFAULT_QUOTE_SHORTCUT)!;
    expect(s).toEqual({ alt: true, shift: true, ctrl: false, meta: false, code: "KeyQ" });
    expect(matchesShortcut(key({ altKey: true, shiftKey: true, code: "KeyQ", key: "Œ" }), s)).toBe(true);
  });

  it("needs exactly its modifiers", () => {
    const s = parseShortcut("Alt+Shift+Q")!;
    expect(matchesShortcut(key({ altKey: true, code: "KeyQ" }), s)).toBe(false);
    expect(matchesShortcut(key({ altKey: true, shiftKey: true, ctrlKey: true, code: "KeyQ" }), s)).toBe(false);
  });

  it("reads aliases, digits and named keys", () => {
    expect(parseShortcut("Cmd+Option+1")).toEqual({ alt: true, shift: false, ctrl: false, meta: true, code: "Digit1" });
    const enter = parseShortcut("Ctrl+Enter")!;
    expect(enter.key).toBe("enter");
    expect(matchesShortcut(key({ ctrlKey: true, key: "Enter", code: "Enter" }), enter)).toBe(true);
    expect(parseShortcut("Ctrl++")?.key).toBe("+");
  });

  it("refuses a combination with no key, or two", () => {
    expect(parseShortcut("Alt+Shift")).toBeNull();
    expect(parseShortcut("A+B")).toBeNull();
  });
});

describe("pending quotes (R-SEL-4)", () => {
  it("cuts at 2,000 characters and marks it, never inside a surrogate pair", () => {
    expect(clipQuote("x".repeat(5000))).toEqual({ text: "x".repeat(LIMITS.quote), shortened: true });
    const emoji = `${"x".repeat(LIMITS.quote - 1)}😀tail`;
    const cut = clipQuote(emoji);
    expect(cut.shortened).toBe(true);
    expect(cut.text).toBe("x".repeat(LIMITS.quote - 1));
    expect(clipQuote("short")).toEqual({ text: "short", shortened: false });
  });

  it("adds in order with the page's path; refuses blank text, a duplicate and a ninth", () => {
    let quotes: readonly PendingQuote[] = [];
    for (let i = 0; i < LIMITS.quotes; i++) {
      const r = addQuote(quotes, `passage ${i}`, "/products/mug");
      expect(r.ok).toBe(true);
      quotes = r.quotes;
    }
    expect(quotes.map((q) => q.text)).toEqual(Array.from({ length: 8 }, (_, i) => `passage ${i}`));
    expect(quotes[0]!.source).toEqual({ path: "/products/mug" });
    expect(addQuote(quotes, "passage 9")).toMatchObject({ ok: false, reason: "limit" });
    expect(addQuote(quotes, "passage 0")).toMatchObject({ ok: false, reason: "duplicate" });
    expect(addQuote([], "   ")).toMatchObject({ ok: false, reason: "empty" });
  });

  it("treats two long selections that cut to the same text as one", () => {
    const first = addQuote([], `${"x".repeat(2000)}a`);
    expect(first.ok).toBe(true);
    expect(addQuote(first.quotes, `${"x".repeat(2000)}b`)).toMatchObject({ ok: false, reason: "duplicate" });
  });

  it("sends text, shortened and source only", () => {
    const r = addQuote([], "x".repeat(2500), "/p");
    expect(toQuoteInputs(r.quotes)).toEqual([{ text: "x".repeat(2000), shortened: true, source: { path: "/p" } }]);
  });
});

describe("the button's place (R-SEL-8, D17)", () => {
  const view = { width: 400, height: 800 };
  const size = { width: 100, height: 30 };
  const offer = (o: Partial<QuoteOffer> = {}): QuoteOffer => ({
    rect: { top: 100, right: 200, bottom: 120, left: 50 },
    touch: false,
    rtl: false,
    ...o,
  });

  it("sits just after the selection's end", () => {
    expect(placeQuoteButton(offer(), size, view)).toEqual({ x: 206, y: 105 });
  });

  it("sits before it in right-to-left text", () => {
    expect(placeQuoteButton(offer({ rtl: true }), size, view).x).toBe(8);
  });

  it("on touch, sits centred below the last line, clear of the handles", () => {
    const at = placeQuoteButton(offer({ touch: true }), size, view);
    expect(at.y).toBeGreaterThanOrEqual(120 + 20);
    expect(at.x).toBe(75);
  });

  it("on touch near the bottom, never moves above the line (the system menu's place): pinned to the bottom edge, off the selection", () => {
    const end = { top: 740, right: 230, bottom: 760, left: 150 };
    const at = placeQuoteButton(offer({ touch: true, rect: end }), size, view);
    expect(at.y).toBe(view.height - size.height - 8);
    expect(at.y).toBeGreaterThan(end.top); // not above the last line
    const covers = at.x < end.right && at.x + size.width > end.left && at.y < end.bottom + 28 && at.y + size.height > end.top;
    expect(covers).toBe(false);
    expect(at.hidden).toBeUndefined();
  });

  it("on touch, even when the only free place below is taken, it is hidden rather than moved above", () => {
    const end = { top: 300, right: 230, bottom: 320, left: 150 };
    const panel = { top: 330, right: 400, bottom: 800, left: 0 };
    const at = placeQuoteButton(offer({ touch: true, rect: end }), size, view, [panel]);
    expect(at.hidden).toBe(true);
    expect(at.y).toBeGreaterThan(end.bottom);
  });

  it("with a pointer, a selection ending just left of the chat panel puts the button on a free side, off the panel", () => {
    const panel = { top: 0, right: 400, bottom: 800, left: 250 };
    const at = placeQuoteButton(offer({ rect: { top: 100, right: 245, bottom: 120, left: 60 } }), size, view, [panel]);
    expect(at.hidden).toBeUndefined();
    expect(at.x + size.width).toBeLessThanOrEqual(panel.left);
  });

  it("stays inside the viewport", () => {
    const at = placeQuoteButton(offer({ rect: { top: 780, right: 395, bottom: 798, left: 300 } }), size, view);
    expect(at.x + size.width).toBeLessThanOrEqual(view.width);
    expect(at.y + size.height).toBeLessThanOrEqual(view.height);
  });
});

describe("tidy", () => {
  it("collapses spaces, keeps line breaks, trims", () => {
    expect(tidy("  a \t b \n\n\n\n c  ")).toBe("a b\n\nc");
  });
});
