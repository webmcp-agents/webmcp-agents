/**
 * `<AgentChat textSelection>` end to end (R-SEL-1, 2, 4, 5, 9; task 4.8): off without the prop, nothing while the
 * panel is closed, a selection made before the chat opens is offered, quotes go with the message and leave the
 * composer, sent quotes sit above the person's words and survive a reload. With voice (task 4.10's decision): a
 * dictated message sends its chips like a typed one; while voice mode runs there is no button and no shortcut; the
 * button never covers the open panel, where the microphone and the voice controls are.
 */
import { fixture, modelContext, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockTranscriber, mockVoice, type RenderedChat, renderChat, text } from "../../src/testing";
import { afterEach, beforeAll, describe, expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";
import { QUOTE_HIGHLIGHT } from "../../src/chat/selection";

const PASSAGE = "Stoneware mug, 350 ml. Hand wash recommended.";
const box = (chat: RenderedChat) => chat.panel.querySelector("textarea") as HTMLTextAreaElement;
const send = (chat: RenderedChat) => chat.part("send") as HTMLButtonElement;
const pending = (chat: RenderedChat) => chat.parts("quoteChip").filter((el) => !el.hasAttribute("data-sent"));
const quoteButton = () => document.querySelector<HTMLElement>('[data-web-agents-ui] [data-wa-part="quoteButton"]');
const pause = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const shortcut = () => userEvent.keyboard("{Alt>}{Shift>}Q{/Shift}{/Alt}");
const highlighted = (): number => (CSS as unknown as { highlights?: Map<string, Set<Range>> }).highlights?.get(QUOTE_HIGHLIGHT)?.size ?? 0;

/** The page's product copy, the text a person quotes. */
const page = () => fixture(`<p id="copy">${PASSAGE}</p>`);

beforeAll(() => modelContext());
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("textSelection in the chat", () => {
  test("without the prop: no selection listener, no button, no shortcut", async ({ user }) => {
    page();
    // React DOM adds its own `selectionchange` listener (for `onSelect`) once per document, on its first root: let it
    // happen first, so the spy sees only what the chat adds
    (await renderChat()).unmount();
    const listen = vi.spyOn(document, "addEventListener");
    const chat = await renderChat();
    expect(listen.mock.calls.some(([type]) => type === "selectionchange")).toBe(false);
    await user.select("350 ml", { offer: false });
    await shortcut();
    await pause();
    expect(quoteButton()).toBeNull();
    expect(pending(chat)).toHaveLength(0);
  });

  test("a closed panel offers nothing", async ({ user }) => {
    page();
    await renderChat({ props: { textSelection: true, defaultOpen: false } });
    await user.select("350 ml", { offer: false });
    await pause();
    expect(quoteButton()).toBeNull();
  });

  test("a selection made before the chat opens is offered, and opening keeps it (the box does not take focus)", async () => {
    page();
    const copy = document.getElementById("copy")!.firstChild as Text;
    document.getSelection()!.setBaseAndExtent(copy, 0, copy, 9);
    const chat = await renderChat({ props: { textSelection: true } });
    await until(() => !!quoteButton(), 2000, "the quote button");
    expect(document.activeElement).not.toBe(box(chat));
    expect(document.getSelection()?.toString()).toBe("Stoneware");
  });

  test("a quote alone cannot be sent: Send waits for the person's words", async ({ user }) => {
    page();
    const chat = await renderChat({ props: { textSelection: true } });
    await user.select("350 ml");
    await user.click(quoteButton()!);
    await until(() => pending(chat).length === 1, 2000, "the chip");
    expect(document.activeElement).toBe(box(chat));
    // aria-disabled, never `disabled`: Stop turns into Send and a disabled button would drop the focus
    expect(send(chat).getAttribute("aria-disabled")).toBe("true");
  });

  test("sending carries the quotes before the text; the chips and the page's mark go", async ({ user }) => {
    page();
    const adapter = mockAdapter([text("It is.")]);
    const chat = await renderChat({ adapter, props: { textSelection: true } });
    await user.select("Hand wash recommended.");
    await user.click(quoteButton()!);
    await until(() => pending(chat).length === 1, 2000, "the chip");
    if ("highlights" in CSS) expect(highlighted()).toBe(1);
    await userEvent.type(box(chat), "is it dishwasher safe?{Enter}");
    await until(() => adapter.requests.length === 1, 2000, "the request");
    const sent = adapter.requests[0]!.messages.at(-1)!;
    expect(sent.parts.map((p) => p.type)).toEqual(["quote", "text"]);
    expect(sent).toHaveQuote("Hand wash recommended.");
    expect(sent.parts[0]).toMatchObject({ source: { path: location.pathname } });
    await until(() => pending(chat).length === 0, 2000, "the chips gone");
    expect(highlighted()).toBe(0);
  });

  test("a sent message shows its quotes above the words, and still does after a reload (4.8)", async ({ user }) => {
    page();
    const storageKey = uniqueName("quotes");
    const adapter = mockAdapter([text("It is.")]);
    const chat = await renderChat({ adapter, props: { textSelection: true, storageKey } });
    await user.select("350 ml");
    await user.click(quoteButton()!);
    await until(() => pending(chat).length === 1, 2000, "the chip");
    await userEvent.type(box(chat), "how big?{Enter}");
    await until(() => chat.host.textContent?.includes("It is.") ?? false, 2000, "the answer");
    const order = (c: RenderedChat) => {
      const message = c.parts("message").find((el) => el.dataset.role === "user")!;
      const quote = message.querySelector('[data-wa-part="quoteChip"][data-sent]');
      const words = [...message.querySelectorAll("*")].find((el) => el.childElementCount === 0 && el.textContent === "how big?");
      return !!quote && !!words && !!(quote.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    expect(chat.host).toHaveQuote("350 ml");
    expect(order(chat)).toBe(true);
    chat.unmount();

    const again = await renderChat({ adapter: mockAdapter([]), props: { textSelection: true, storageKey } });
    await until(() => again.parts("message").length > 0, 2000, "the restored thread");
    expect(again.host).toHaveQuote("350 ml");
    expect(order(again)).toBe(true);
  });

  // no-hardcoded-strings.browser.test.tsx walks the chat without `textSelection`: its quote parts are checked here
  test("its strings all come from the catalog, and every quote part renders (sentinel)", async ({ user }) => {
    // seven passages, one past the 2,000-character cap (a shortened chip): the limit of eight; then a ninth
    const long = "glaze ".repeat(400).trim();
    fixture(`${Array.from({ length: 8 }, (_, i) => `<p>Passage ${i + 1}.</p>`).join("")}<p id="long">${long}</p>`);
    const chat = await renderChat({ sentinel: true, props: { textSelection: true } });
    // the page's own words, as the chips and their remove buttons show them (an excerpt can cut "glaze" anywhere)
    const allow = [/Passage \d\./g, /[aeglz …]+/g];
    const seen = new Set<string>();
    const look = async () => {
      await expect(chat).toHaveNoHardcodedText({ allow });
      const button = quoteButton();
      if (button) await expect(button).toHaveNoHardcodedText({ allow });
      for (const el of document.querySelectorAll("[data-web-agents-ui] [data-wa-part]")) seen.add(el.getAttribute("data-wa-part")!);
    };
    // the first by its button; the rest by the shortcut (lower passages, and the long one's last line, sit under the
    // panel on this narrow viewport, where the button stays hidden)
    await user.select("Passage 1.");
    await until(() => !!quoteButton(), 2000, "the quote button");
    await look();
    await user.click(quoteButton()!);
    const byShortcut = async (passage: string, chips: number) => {
      await user.select(passage);
      await pause();
      await shortcut();
      await until(() => pending(chat).length === chips, 2000, `${chips} chips`);
    };
    for (let i = 2; i <= 7; i++) await byShortcut(`Passage ${i}.`, i);
    await byShortcut(long, 8);
    await look();
    await user.select("Passage 8.");
    await pause();
    await shortcut();
    await until(() => !!chat.part("quoteNotice"), 2000, "the limit said");
    expect(pending(chat)).toHaveLength(8);
    await look();
    expect(
      ["quoteButton", "quotes", "quoteChip", "quoteText", "quoteShortened", "quoteRemove", "quoteNotice"].filter((p) => !seen.has(p)),
    ).toEqual([]);
  });
});

describe("quotes and voice", () => {
  test("a dictated message sends its chips like a typed one", async ({ user }) => {
    page();
    const adapter = mockAdapter([text("Yes.")]);
    const transcriber = mockTranscriber(["is it dishwasher safe"]);
    const chat = await renderChat({ adapter, props: { textSelection: true, transcriber } });
    await user.select("Hand wash recommended.");
    await user.click(quoteButton()!);
    await until(() => pending(chat).length === 1, 2000, "the chip");
    await user.click(chat.part("micButton")!);
    await until(() => box(chat).value === "is it dishwasher safe", 2000, "the dictated words");
    await user.click(chat.part("micButton")!);
    await until(() => !transcriber.microphoneOpen, 2000, "the microphone released");
    await user.click(send(chat));
    await until(() => adapter.requests.length === 1, 2000, "the request");
    expect(adapter.requests[0]!.messages.at(-1)).toHaveQuote("Hand wash recommended.");
    await until(() => pending(chat).length === 0, 2000, "the chips gone");
  });

  test("while voice mode runs: no quote button and no shortcut; the chips already there stay", async ({ user }) => {
    page();
    const voice = mockVoice([{ wait: 10_000 }]);
    const chat = await renderChat({ props: { textSelection: true, voice } });
    await user.select("350 ml");
    await user.click(quoteButton()!);
    await until(() => pending(chat).length === 1, 2000, "the chip");

    await user.click(chat.part("voiceButton")!);
    await until(() => chat.part("voice")?.hasAttribute("data-active") ?? false, 2000, "voice mode on");
    await user.select("Stoneware", { offer: false });
    await pause();
    expect(quoteButton()).toBeNull();
    await shortcut();
    await pause();
    expect(pending(chat)).toHaveLength(1);
    // the voice control keeps its focus: nothing took it
    expect(document.activeElement?.closest('[data-wa-part="quoteButton"]')).toBeNull();
  });

  test("the quote button never covers the open panel (its microphone and voice controls)", async ({ user }) => {
    const transcriber = mockTranscriber();
    const chat = await renderChat({ props: { textSelection: true, transcriber } });
    const panel = chat.panel.getBoundingClientRect();
    // a passage ending just before the panel's edge, where the button would sit by default
    fixture(
      `<p id="edge" style="position:fixed;margin:0;top:${Math.max(8, panel.top + 40)}px;` +
        `inset-inline-start:${Math.max(0, panel.left - 120)}px;width:110px">Edge words here</p>`,
    );
    await user.select("Edge words");
    const button = quoteButton()!;
    const style = getComputedStyle(button);
    if (style.visibility !== "hidden") {
      const r = button.getBoundingClientRect();
      const overlaps = r.left < panel.right && r.right > panel.left && r.top < panel.bottom && r.bottom > panel.top;
      expect(overlaps).toBe(false);
    }
    expect(chat.part("micButton")).not.toBeNull();
  });
});
