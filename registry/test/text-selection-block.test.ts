/**
 * The agent-chat block's `textSelection` (task 4.11, R-SEL-1, 2, 5, 9): off by default, on the chat's own
 * `useTextSelection` (never selection code of its own), quotes sent with the text and cleared after, off while voice
 * mode runs, and a quote button placed by `placeQuoteButton` away from the open panel. The registry has no browser
 * project: markup is server-rendered, the rest is read from the source or checked through the exported functions.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { placeQuoteButton, QUOTE_HIGHLIGHT, type QuoteOffer } from "@webmcp-agents/client/chat";
import { mockAdapter, text } from "@webmcp-agents/client/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentChatBlock } from "../default/agent-chat/agent-chat";

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, "..", "default", "agent-chat", "agent-chat.tsx"), "utf8");

/** The open block's markup, with or without `textSelection`. */
const markup = (textSelection?: boolean) =>
  renderToStaticMarkup(
    createElement(AgentChatBlock, { llm: mockAdapter([text("ok")]), defaultOpen: true, storageKey: false, textSelection }),
  );

describe("agent-chat block: textSelection", () => {
  it("is off by default: no highlight rule, no quote list, no button", () => {
    const html = markup();
    expect(html).not.toContain(`::highlight(${QUOTE_HIGHLIGHT})`);
    expect(html).not.toContain('data-wa-part="quoteButton"');
    expect(html).not.toContain('data-wa-part="quotes"');
  });

  it("on: the page's highlight rule is there; no button before anything is selected", () => {
    const html = markup(true);
    expect(html).toContain(`::highlight(${QUOTE_HIGHLIGHT})`);
    expect(html).not.toContain('data-wa-part="quoteButton"');
  });

  it("runs on the chat's hook, off while voice mode runs (no button over its controls, no shortcut)", () => {
    expect(code).toMatch(/useTextSelection\(\{ textSelection, open: open && voiceMode\.state === "idle", inputRef, t \}\)/);
    expect(code).not.toMatch(/addEventListener\("selectionchange"/);
  });

  it("sends the quotes with the text (a dictated message too: same submit), then clears them", () => {
    expect(code).toContain("chat.sendMessage({ text, quotes: quoting.inputs.length ? quoting.inputs : undefined });");
    expect(code.indexOf("quoting.clear();")).toBeGreaterThan(code.indexOf("chat.sendMessage({ text, quotes"));
    // Backspace in an empty box removes the last chip, before Enter is looked at
    expect(code.indexOf("quoting.onComposerKeyDown(e)")).toBeLessThan(code.indexOf('e.key === "Enter"'));
  });

  it("the button's press keeps the selection and the focus (it never takes them from the page or a voice control)", () => {
    expect(code).toMatch(/onPointerDown=\{hold\}/);
    expect(code).toMatch(/onMouseDown=\{hold\}/);
    expect(code).toContain('popover="manual"');
    // placed off the panel and off every other library UI host
    expect(code).toContain("libraryUIRects(el.ownerDocument, el)");
  });
});

describe("the quote button never covers the open panel", () => {
  const viewport = { width: 1280, height: 800 };
  const size = { width: 120, height: 32 };
  const panel = { top: 144, right: 1264, bottom: 784, left: 864 };
  const offer = (rect: QuoteOffer["rect"], touch = false): QuoteOffer => ({ rect, touch, rtl: false });
  const overlaps = (at: { x: number; y: number }, box: typeof panel) =>
    at.x < box.right && at.x + size.width > box.left && at.y < box.bottom && at.y + size.height > box.top;

  it("a selection just left of the panel: the button goes to a free side", () => {
    const at = placeQuoteButton(offer({ top: 400, right: 860, bottom: 420, left: 700 }), size, viewport, [panel]);
    expect(at.hidden).toBeUndefined();
    expect(overlaps(at, panel)).toBe(false);
  });

  it("no free place: hidden rather than over the microphone", () => {
    const everywhere = { top: 0, right: viewport.width, bottom: viewport.height, left: 0 };
    expect(placeQuoteButton(offer({ top: 400, right: 600, bottom: 420, left: 500 }), size, viewport, [everywhere]).hidden).toBe(true);
  });
});
