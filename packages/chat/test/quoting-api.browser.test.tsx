/**
 * The quoting controls as one object (task 2.8, R-CUSTOM-2): `useTextSelection({ chat, inputRef })` turns quoting on
 * with the chat's words, `QuoteButton` and `QuoteChips` take its value as `quoting`, `QuoteChips quotes sent` shows a
 * sent message's quotes; `SentQuotes` and the spread-out props still work and warn once in development.
 */
import { DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { fixture, sleep, test, until } from "@webmcp-agents/testing";
import { mockAdapter } from "@webmcp-agents/testing/chat";
import { useRef } from "react";
import { afterEach, describe, expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../src/styles/chat.css";
import { QuoteButton } from "../src/components/QuoteButton";
import { QuoteChips, SentQuotes } from "../src/components/QuoteChip";
import { type TextSelectionControls, useTextSelection } from "../src/selection/use-text-selection";
import { es } from "../src/locales/es";
import { useAgentChat } from "../src/session/use-agent-chat";

let controls: TextSelectionControls;

/** A custom chat: `useAgentChat`, the quoting hook with only `chat` and `inputRef`, and the two controls. */
function Custom({ locale }: { locale?: "en" | "es" }) {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false, locale, messages: locale === "es" ? es : undefined });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  controls = useTextSelection({ chat, inputRef });
  return (
    <div data-web-agents-ui="test-chat" className="wa-chat">
      <QuoteChips quoting={controls} />
      <textarea ref={inputRef} aria-label="Message" onKeyDown={(e) => controls.onComposerKeyDown(e)} />
      <QuoteButton quoting={controls} />
    </div>
  );
}

/** Quoting turned off by the app. */
function Off() {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  controls = useTextSelection({ chat, inputRef, textSelection: false });
  return <QuoteButton quoting={controls} />;
}

/** The controls' fields passed one by one (the replaced form). */
function Legacy() {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const c = useTextSelection({ chat, inputRef });
  controls = c;
  return (
    <div data-web-agents-ui="test-chat" className="wa-chat">
      <QuoteChips quotes={c.quotes} remove={c.remove} notice={c.notice} announcement={c.announcement} />
      <textarea ref={inputRef} aria-label="Message" />
      <QuoteButton offer={c.offer} quote={c.quote} />
    </div>
  );
}

const quoteButton = () => document.querySelector<HTMLButtonElement>('[data-wa-part="quoteButton"]');
const chipTexts = () =>
  [...document.querySelectorAll<HTMLElement>('[data-wa-part="quoteChip"]')].map(
    (c) => c.querySelector('[data-wa-part="quoteText"]')?.textContent ?? "",
  );

function selectText(node: Node): void {
  const text = node.firstChild ?? node;
  document.getSelection()!.setBaseAndExtent(text, 0, text, (text.textContent ?? "").length);
}

/** Development warnings on; what they said, without `useAgentChat({ adapter })`'s own (these tests use a mock adapter). */
const on = () => {
  (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
  const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
  return { said: () => spy.mock.calls.map((c) => String(c[0])).filter((s) => !s.includes("#chat-adapter")) };
};

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
  resetDeprecations();
  vi.restoreAllMocks();
});

describe("useTextSelection({ chat, inputRef })", () => {
  test("is on with only the chat: the button offers the selection, a press adds a chip, the box takes focus", async () => {
    const page = fixture("<p>Stoneware mug, 350 ml, dishwasher safe.</p>");
    const warn = on();
    await render(<Custom />);
    expect(controls.enabled).toBe(true);
    selectText(page.querySelector("p")!);
    await until(() => !!quoteButton(), 2000, "the quote button");
    await userEvent.click(quoteButton()!);
    await until(() => chipTexts().length === 1, 2000, "the chip");
    expect(chipTexts()[0]).toContain("Stoneware mug");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Message");
    // the chip list's remove button, in the chat's words
    expect(document.querySelector('[data-wa-part="quoteRemove"]')?.getAttribute("aria-label")).toMatch(/Remove/);
    // the new forms never warn
    expect(warn.said()).toEqual([]);
  });

  test("speaks the chat's language: its announcement comes from the chat's catalog", async () => {
    const page = fixture("<p>Taza de gres, 350 ml.</p>");
    await render(<Custom locale="es" />);
    selectText(page.querySelector("p")!);
    await until(() => !!quoteButton(), 2000, "the quote button");
    await userEvent.click(quoteButton()!);
    await until(() => controls.announcement !== "", 2000, "the announcement");
    expect(controls.announcement).not.toBe("Quote added.");
  });

  test("textSelection: false still turns it off", async () => {
    const page = fixture("<p>Stoneware mug.</p>");
    await render(<Off />);
    selectText(page.querySelector("p")!);
    await sleep(300);
    expect(controls.enabled).toBe(false);
    expect(quoteButton()).toBeNull();
  });
});

describe("a sent message's quotes", () => {
  const quotes = [{ type: "quote" as const, text: "Stoneware mug, 350 ml.", source: { path: "/p/mug" } }];

  test("QuoteChips quotes sent: the chips, no remove buttons, nothing when there are none", async () => {
    const warn = on();
    const screen = await render(
      <div className="wa-chat">
        <QuoteChips quotes={quotes} sent />
      </div>,
    );
    expect(chipTexts()).toEqual(["Stoneware mug, 350 ml."]);
    expect(document.querySelector('[data-wa-part="quoteRemove"]')).toBeNull();
    await screen.rerender(
      <div className="wa-chat">
        <QuoteChips quotes={[]} sent />
      </div>,
    );
    expect(document.querySelector('[data-wa-part="quoteChip"]')).toBeNull();
    expect(warn.said()).toEqual([]);
  });

  test("SentQuotes still renders them, and warns once in development", async () => {
    const warn = on();
    await render(
      <div className="wa-chat">
        <SentQuotes quotes={quotes} />
        <SentQuotes quotes={quotes} />
      </div>,
    );
    expect(chipTexts()).toEqual(["Stoneware mug, 350 ml.", "Stoneware mug, 350 ml."]);
    expect(warn.said()).toEqual([
      "[webmcp-agents] SentQuotes is deprecated: render <QuoteChips quotes={…} sent />. See /docs/more/migration#sent-quotes",
    ]);
  });
});

describe("the spread-out props", () => {
  test("QuoteChips and QuoteButton with the controls' fields one by one still work, and warn once each", async () => {
    const warn = on();
    const page = fixture("<p>Stoneware mug, 350 ml.</p>");
    await render(<Legacy />);
    selectText(page.querySelector("p")!);
    await until(() => !!quoteButton(), 2000, "the quote button");
    await userEvent.click(quoteButton()!);
    await until(() => chipTexts().length === 1, 2000, "the chip");
    const said = warn.said();
    expect(said.filter((s) => s.includes("#quote-controls"))).toHaveLength(2);
    expect(said.some((s) => s.startsWith("[webmcp-agents] <QuoteChips quotes remove notice announcement> is deprecated"))).toBe(true);
    expect(said.some((s) => s.startsWith("[webmcp-agents] <QuoteButton offer quote> is deprecated"))).toBe(true);
  });
});
