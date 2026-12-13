import { fixture, sleep, test, until } from "@webmcp-agents/testing";
import { useRef, useState } from "react";
import { afterEach, describe, expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { render } from "vitest-browser-react";
import "../src/styles/chat.css";
import { QuoteButton } from "../src/components/QuoteButton";
import { QuoteChips } from "../src/components/QuoteChip";
import { useChatContext } from "../src/customize/context";
import { QUOTE_HIGHLIGHT } from "../src/selection/highlight";
import { type TextSelectionControls, useTextSelection } from "../src/selection/use-text-selection";
import { TOUCH_SETTLE_MS } from "../src/selection/watcher";
import type { TextSelectionOptions } from "../src/selection/types";

// ---------- the harness: the hook, the button, the chips and a message box, inside library UI like the chat ----------

let controls: TextSelectionControls;

function Harness({ textSelection = true, open = true }: { textSelection?: boolean | TextSelectionOptions; open?: boolean }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const { t } = useChatContext();
  controls = useTextSelection({ textSelection, open, inputRef, t });
  return (
    <div data-web-agents-ui="test-chat" className="wa-chat">
      <p id="chat-own-text">Chat transcript text that is never quotable.</p>
      <QuoteChips quotes={controls.quotes} remove={controls.remove} notice={controls.notice} announcement={controls.announcement} />
      <textarea
        ref={inputRef}
        aria-label="Message"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => controls.onComposerKeyDown(e)}
      />
      <QuoteButton offer={controls.offer} quote={controls.quote} />
    </div>
  );
}

const quoteButton = () => document.querySelector<HTMLButtonElement>('[data-wa-part="quoteButton"]');
const chips = () => [...document.querySelectorAll<HTMLElement>('[data-wa-part="quoteChip"]')];
const chipTexts = () => chips().map((c) => c.querySelector('[data-wa-part="quoteText"]')?.textContent ?? "");
const messageBox = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')!;

/** Select the text of `node` (or `node`'s `from`–`to` characters) as a script would: a `selectionchange` follows. */
function selectText(node: Node, from?: number, to?: number): void {
  const text = node.nodeType === Node.TEXT_NODE ? node : (node.firstChild ?? node);
  const sel = document.getSelection()!;
  sel.setBaseAndExtent(text, from ?? 0, text, to ?? (text.textContent ?? "").length);
}

/** Select from the start of `a` to the end of `b`. */
function selectAcross(a: Node, b: Node): void {
  const end = b.lastChild ?? b;
  document.getSelection()!.setBaseAndExtent(a.firstChild ?? a, 0, end, (end.textContent ?? "").length);
}

const offered = () => until(() => !!quoteButton(), 2000, "the quote button");
/** Wait long enough for any offer to have shown (the watcher reads 120 ms after a change). */
const settled = () => sleep(300);

afterEach(() => {
  document.getSelection()?.removeAllRanges();
});

/**
 * React DOM adds its own `selectionchange` listener (for `onSelect`) on the document with its first root, once per
 * document. A root of its own, mounted and gone, so a spy sees only what the chat adds.
 */
function warmUpReactDom(): void {
  const box = document.createElement("div");
  document.body.append(box);
  const root = createRoot(box);
  flushSync(() => root.render(<p />));
  root.unmount();
  box.remove();
}

describe("capture is opt-in and only while open (R-SEL-1, D16)", () => {
  test("the prop off: no selection listener on the document, and nothing appears", async () => {
    warmUpReactDom();
    const spy = vi.spyOn(document, "addEventListener");
    const page = fixture("<p>Stoneware mug, 350 ml, dishwasher safe.</p>");
    await render(<Harness textSelection={false} />);
    expect(spy.mock.calls.map(([type]) => type)).not.toContain("selectionchange");
    spy.mockRestore();
    selectText(page.querySelector("p")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("the panel closed: nothing appears", async () => {
    const page = fixture("<p>Stoneware mug, 350 ml, dishwasher safe.</p>");
    await render(<Harness open={false} />);
    selectText(page.querySelector("p")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("closing the panel removes the listeners", async () => {
    const remove = vi.spyOn(document, "removeEventListener");
    const screen = await render(<Harness />);
    await screen.rerender(<Harness open={false} />);
    expect(remove.mock.calls.map(([type]) => type)).toContain("selectionchange");
    remove.mockRestore();
  });

  test("opening with text already selected offers it at that selection", async () => {
    const page = fixture("<p>Stoneware mug, 350 ml, dishwasher safe.</p>");
    const p = page.querySelector("p")!;
    selectText(p);
    await render(<Harness />);
    await offered();
    const button = quoteButton()!.getBoundingClientRect();
    const line = p.getBoundingClientRect();
    // beside the selection's last line, not somewhere else on the page
    expect(Math.abs(button.top + button.height / 2 - line.bottom)).toBeLessThan(button.height + 12);
  });
});

describe("what is quotable (R-SEL-6, R-RED-7)", () => {
  test("a password field: no button, and the shortcut does nothing", async () => {
    const page = fixture('<input type="password" value="hunter2-secret">');
    await render(<Harness />);
    const field = page.querySelector("input")!;
    field.focus();
    field.setSelectionRange(0, field.value.length);
    await settled();
    expect(quoteButton()).toBeNull();
    await userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
    expect(chips()).toHaveLength(0);
  });

  test("a card-number field (autocomplete cc-number): no button", async () => {
    const page = fixture('<input type="text" autocomplete="cc-number" value="4242 4242 4242 4242">');
    await render(<Harness />);
    const field = page.querySelector("input")!;
    field.focus();
    field.setSelectionRange(0, field.value.length);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("a region marked data-agent-sensitive: no button", async () => {
    const page = fixture("<div data-agent-sensitive><p>Account 12-3456-78</p></div>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("a region the app opted out (data-agent-no-quote): no button", async () => {
    const page = fixture("<div data-agent-no-quote><p>Internal note: do not share.</p></div>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("the chat's own text: no button", async () => {
    await render(<Harness />);
    selectText(document.getElementById("chat-own-text")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("a selection across a boundary quotes the quotable side only", async () => {
    const page = fixture('<article><p id="a">Hand wash recommended.</p></article><p id="b" data-agent-no-quote>Supplier cost: 2.10</p>');
    await render(<Harness />);
    selectAcross(page.querySelector("#a")!, page.querySelector("#b")!);
    await offered();
    await userEvent.click(quoteButton()!);
    expect(chipTexts()).toEqual(["Hand wash recommended."]);
  });

  test("text the page made unselectable is left out, as the browser leaves it out of the selection", async () => {
    // a triple click on #a in Chrome runs the range into the form after it, past a `user-select: none` label
    const page = fixture(
      '<p id="a">Waxed canvas, big enough for a laptop.</p><div><label style="user-select: none">Quantity</label><div id="b"><button aria-label="Decrease"><svg width="8" height="8"></svg></button><input value="1"></div></div>',
    );
    await render(<Harness />);
    const a = page.querySelector("#a")!;
    document.getSelection()!.setBaseAndExtent(a.firstChild!, 0, page.querySelector("#b")!, 1);
    await offered();
    await userEvent.click(quoteButton()!);
    expect(chipTexts()).toEqual(["Waxed canvas, big enough for a laptop."]);
  });

  test("whitespace only: no button", async () => {
    const page = fixture("<p>     </p>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("an image only: no button", async () => {
    const page = fixture('<p><img alt="A mug" width="40" height="40" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></p>');
    await render(<Harness />);
    const p = page.querySelector("p")!;
    document.getSelection()!.setBaseAndExtent(p, 0, p, 1);
    await settled();
    expect(quoteButton()).toBeNull();
  });

  test("a plain textarea on the page is quotable", async () => {
    const page = fixture("<textarea>Gift wrap, please.</textarea>");
    await render(<Harness />);
    const field = page.querySelector("textarea")!;
    field.focus();
    field.setSelectionRange(0, 9);
    await offered();
    await userEvent.click(quoteButton()!);
    expect(chipTexts()).toEqual(["Gift wrap"]);
  });

  test("text inside an open shadow root is quotable", async () => {
    const page = fixture('<div id="host"></div>');
    const root = page.querySelector("#host")!.attachShadow({ mode: "open" });
    root.innerHTML = "<p>Made in Portugal.</p>";
    await render(<Harness />);
    const p = root.querySelector("p")!;
    selectText(p);
    // the roots come from the last event's composed path
    p.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, composed: true }));
    await offered();
    await userEvent.click(quoteButton()!);
    expect(chipTexts()).toEqual(["Made in Portugal."]);
  });
});

describe("the quote button (R-SEL-2, R-SEL-8, R-SEL-11, D17)", () => {
  test("leaves the selection and the focus alone until it is pressed; then quotes and focuses the message box", async () => {
    const page = fixture('<button type="button" id="elsewhere">Elsewhere</button><p>Stoneware, 350 ml.</p>');
    await render(<Harness />);
    const elsewhere = page.querySelector<HTMLButtonElement>("#elsewhere")!;
    elsewhere.focus();
    selectText(page.querySelector("p")!);
    await offered();
    expect(document.activeElement).toBe(elsewhere);
    expect(document.getSelection()!.toString()).toBe("Stoneware, 350 ml.");
    const button = quoteButton()!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.textContent?.trim()).toBeTruthy();
    if ("popover" in HTMLElement.prototype) expect(button.matches(":popover-open")).toBe(true);

    await userEvent.click(button);
    expect(chipTexts()).toEqual(["Stoneware, 350 ml."]);
    expect(document.activeElement).toBe(messageBox());
    await until(() => !quoteButton(), 1000, "the button to go");
  });

  test("goes away when the selection collapses", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await offered();
    document.getSelection()!.collapseToEnd();
    await until(() => !quoteButton(), 1000, "the button to go");
  });

  test("goes away when the selection scrolls out of view", async () => {
    const page = fixture('<p>Stoneware, 350 ml.</p><div style="height:4000px"></div>');
    await render(<Harness />);
    const p = page.querySelector("p")!;
    p.scrollIntoView({ block: "center" });
    selectText(p);
    await offered();
    window.scrollBy(0, 3000);
    await until(() => !quoteButton(), 1000, "the button to go");
    window.scrollTo(0, 0);
  });

  test("on touch: nothing while the handles move, then below the last line, inside the viewport", async () => {
    const page = fixture('<p style="width:300px">Stoneware mug, 350 ml. Hand wash recommended for the glaze.</p>');
    await render(<Harness />);
    const p = page.querySelector("p")!;
    const text = p.firstChild!;
    p.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, pointerType: "touch" }));
    // dragging a handle: the selection keeps changing
    for (const end of [10, 20, 30]) {
      document.getSelection()!.setBaseAndExtent(text, 0, text, end);
      await sleep(100);
      expect(quoteButton()).toBeNull();
    }
    p.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, composed: true, pointerType: "touch" }));
    await sleep(TOUCH_SETTLE_MS / 2);
    expect(quoteButton()).toBeNull();
    await offered();
    const button = quoteButton()!;
    expect(button.dataset.touch).toBe("true");
    const box = button.getBoundingClientRect();
    const range = document.getSelection()!.getRangeAt(0);
    const lines = [...range.getClientRects()];
    expect(box.top).toBeGreaterThanOrEqual(lines.at(-1)!.bottom);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  test("on touch: a scroll while a handle is dragged again (the page autoscrolling) brings no button back", async () => {
    const page = fixture('<p style="width:300px">Stoneware mug, 350 ml. Hand wash recommended for the glaze.</p>');
    await render(<Harness />);
    const p = page.querySelector("p")!;
    const text = p.firstChild!;
    // a first selection settles and is offered
    p.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, pointerType: "touch" }));
    document.getSelection()!.setBaseAndExtent(text, 0, text, 10);
    p.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, composed: true, pointerType: "touch" }));
    await offered();
    // the person drags a handle (no pointer event reaches the page) while the page scrolls under it
    for (const end of [20, 30, 40]) {
      document.getSelection()!.setBaseAndExtent(text, 0, text, end);
      await sleep(50);
      document.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("resize"));
      await sleep(50);
      expect(quoteButton()).toBeNull();
    }
    // once it settles, the button is offered for the new selection
    await offered();
    expect(document.getSelection()!.toString()).toBe((text.textContent ?? "").slice(0, 40));
  });

  test("the button never sits over another library UI host (the devtools, a second chat)", async () => {
    const other = document.createElement("div");
    other.setAttribute("data-web-agents-ui", "");
    other.style.cssText = "position:fixed;top:0;bottom:0;right:0;width:200px;background:#eee";
    document.body.append(other);
    try {
      const page = fixture('<p style="position:fixed;top:120px;width:200px;margin:0">Stoneware mug, 350 ml.</p>');
      const p = page.querySelector("p")!;
      // the selection ends just before the host: the button's first place would cover it
      p.style.left = `${Math.max(0, other.getBoundingClientRect().left - 210)}px`;
      await render(<Harness />);
      selectText(p);
      await offered();
      const host = other.getBoundingClientRect();
      const box = quoteButton()!.getBoundingClientRect();
      if (getComputedStyle(quoteButton()!).visibility !== "hidden") {
        const overlaps = box.left < host.right && box.right > host.left && box.top < host.bottom && box.bottom > host.top;
        expect(overlaps).toBe(false);
      }
    } finally {
      other.remove();
    }
  });
});

describe("the shortcut (R-SEL-3)", () => {
  test("Alt+Shift+Q quotes the selection and focuses the message box", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
    expect(chipTexts()).toEqual(["Stoneware, 350 ml."]);
    expect(document.activeElement).toBe(messageBox());
  });

  test("with nothing selected: nothing changes and the key press is not swallowed", async () => {
    await render(<Harness />);
    const seen: boolean[] = [];
    const listener = (e: KeyboardEvent) => {
      if (e.code === "KeyQ") seen.push(e.defaultPrevented);
    };
    window.addEventListener("keydown", listener);
    await userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
    window.removeEventListener("keydown", listener);
    expect(chips()).toHaveLength(0);
    expect(seen).toEqual([false]);
  });

  test("shortcut: false removes it", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness textSelection={{ shortcut: false }} />);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
    expect(chips()).toHaveLength(0);
  });

  test("a custom combination replaces the default", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness textSelection={{ shortcut: "Ctrl+Shift+K" }} />);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
    expect(chips()).toHaveLength(0);
    await userEvent.keyboard("{Control>}{Shift>}K{/Shift}{/Control}");
    expect(chipTexts()).toEqual(["Stoneware, 350 ml."]);
  });
});

describe("the chips (R-SEL-4, R-SEL-11)", () => {
  /** Quote `text` through the button. */
  async function quote(text: string): Promise<void> {
    const page = fixture(`<p>${text}</p>`);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.click(quoteButton()!);
    await until(() => !quoteButton(), 1000, "the button to go");
  }

  test("several quotes show in the order they were added", async () => {
    await render(<Harness />);
    await quote("First passage.");
    await quote("Second passage.");
    await quote("Third passage.");
    expect(chipTexts()).toEqual(["First passage.", "Second passage.", "Third passage."]);
    expect(controls.inputs.map((q) => q.text)).toEqual(["First passage.", "Second passage.", "Third passage."]);
    // where each came from: this page
    expect(controls.inputs[0]!.source).toEqual({ path: location.pathname });
  });

  test("a chip's remove button removes that chip, and is named for its quote", async () => {
    await render(<Harness />);
    await quote("Keep this one.");
    await quote("Remove this one.");
    const remove = chips()[1]!.querySelector<HTMLButtonElement>('[data-wa-part="quoteRemove"]')!;
    expect(remove.getAttribute("aria-label")).toContain("Remove this one.");
    await userEvent.click(remove);
    expect(chipTexts()).toEqual(["Keep this one."]);
    expect(document.activeElement).toBe(messageBox());
  });

  test("Backspace at the start of an empty message box removes the last chip", async () => {
    await render(<Harness />);
    await quote("First passage.");
    await quote("Second passage.");
    messageBox().focus();
    await userEvent.keyboard("{Backspace}");
    expect(chipTexts()).toEqual(["First passage."]);
    // with text in the box, Backspace edits the text
    await userEvent.type(messageBox(), "ab{Backspace}");
    expect(chipTexts()).toEqual(["First passage."]);
    expect(messageBox().value).toBe("a");
  });

  test("a 5,000-character selection becomes a 2,000-character chip marked shortened", async () => {
    await render(<Harness />);
    await quote("x".repeat(5000));
    expect(chipTexts()[0]).toHaveLength(2000);
    expect(chips()[0]!.dataset.shortened).toBe("true");
    expect(chips()[0]!.querySelector('[data-wa-part="quoteShortened"]')).not.toBeNull();
    expect(controls.inputs[0]).toMatchObject({ shortened: true });
  });

  test("the ninth quote is not added, and the chat says the limit is reached", async () => {
    await render(<Harness />);
    for (let i = 1; i <= 8; i++) await quote(`Passage ${i}.`);
    expect(chips()).toHaveLength(8);
    const page = fixture("<p>Passage 9.</p>");
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.click(quoteButton()!);
    expect(chips()).toHaveLength(8);
    expect(document.querySelector('[data-wa-part="quoteNotice"]')?.textContent).toBeTruthy();
    expect(controls.notice).toBeTruthy();
    expect(controls.announcement.replace("​", "")).toBe(controls.notice);
  });

  test("the same text twice adds one chip", async () => {
    await render(<Harness />);
    await quote("Stoneware, 350 ml.");
    await quote("Stoneware, 350 ml.");
    expect(chips()).toHaveLength(1);
  });

  test("adding and removing are announced once in a polite live region", async () => {
    await render(<Harness />);
    const region = document.querySelector<HTMLElement>('.wa-chat [role="status"][aria-live="polite"]')!;
    await quote("Stoneware, 350 ml.");
    const added = region.textContent;
    expect(added).toBeTruthy();
    await userEvent.click(chips()[0]!.querySelector<HTMLButtonElement>('[data-wa-part="quoteRemove"]')!);
    expect(region.textContent).toBeTruthy();
    expect(region.textContent).not.toBe(added);
  });

  test("clear() empties the chips (after a send)", async () => {
    await render(<Harness />);
    await quote("Stoneware, 350 ml.");
    controls.clear();
    await until(() => chips().length === 0, 1000, "the chips to go");
  });
});

describe("the highlight (R-SEL-9, D18)", () => {
  const supported = typeof CSS !== "undefined" && "highlights" in CSS;
  const highlight = () => (CSS as unknown as { highlights: Map<string, Set<AbstractRange>> }).highlights.get(QUOTE_HIGHLIGHT);

  test.skipIf(!supported)("marks the passage while its chip exists, and stops when it is removed", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.click(quoteButton()!);
    // focus moved to the message box; the passage is still marked
    expect(document.activeElement).toBe(messageBox());
    await until(() => (highlight()?.size ?? 0) === 1, 1000, "the highlight");
    await userEvent.click(chips()[0]!.querySelector<HTMLButtonElement>('[data-wa-part="quoteRemove"]')!);
    await until(() => !highlight(), 1000, "the highlight to clear");
  });

  test.skipIf(!supported)("is cleared by clear() (a send)", async () => {
    const page = fixture("<p>Stoneware, 350 ml.</p>");
    await render(<Harness />);
    selectText(page.querySelector("p")!);
    await offered();
    await userEvent.click(quoteButton()!);
    await until(() => !!highlight(), 1000, "the highlight");
    controls.clear();
    await until(() => !highlight(), 1000, "the highlight to clear");
  });

  test("the passage leaving the page: the chip keeps its text and nothing throws", async () => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener("error", onError);
    const page = fixture("<p id='gone'>Limited edition glaze.</p><p id='other'>Second passage.</p>");
    await render(<Harness />);
    selectText(page.querySelector("#gone")!);
    await offered();
    await userEvent.click(quoteButton()!);
    page.querySelector("#gone")!.remove();
    // the next change recomputes the highlight over a range whose text is gone
    selectText(page.querySelector("#other")!);
    await offered();
    await userEvent.click(quoteButton()!);
    window.removeEventListener("error", onError);
    expect(chipTexts()).toEqual(["Limited edition glaze.", "Second passage."]);
    expect(errors).toEqual([]);
  });

  test("without CSS.highlights, quoting works the same and nothing throws", async () => {
    vi.stubGlobal("Highlight", undefined);
    try {
      const page = fixture("<p>Stoneware, 350 ml.</p>");
      await render(<Harness />);
      selectText(page.querySelector("p")!);
      await offered();
      await userEvent.click(quoteButton()!);
      expect(chipTexts()).toEqual(["Stoneware, 350 ml."]);
      controls.clear();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
