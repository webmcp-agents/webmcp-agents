/**
 * Read-aloud in the chat (group 8: R-TTS-1, R-TTS-2, R-TTS-3, R-TTS-6, R-TTS-9, R-TTS-10), on the testing kit's
 * `mockSpeaker`: no audio device, no model, no network.
 */
import { defineWebTool, registerWebTool } from "@webmcp-agents/core";
import { cleanupFixtures, modelContext, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockSpeaker, renderChat, text, toolCall } from "../../src/testing";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";
import type { AgentMessage } from "@webmcp-agents/core/internal";
import { canReadAloud, spokenText } from "../../src/chat/voice/read-aloud";

type Chat = Awaited<ReturnType<typeof renderChat>>;

const box = (chat: Chat) => chat.panel.querySelector("textarea") as HTMLTextAreaElement;
const buttons = (chat: Chat) => chat.parts("readAloudButton") as HTMLButtonElement[];
const assistantCount = (chat: Chat) => chat.panel.querySelectorAll('[data-wa-part="message"][data-role="assistant"]').length;

/** A trusted press from the keyboard: Playwright refuses to click an `aria-disabled` button, the person can still press it. */
async function press(button: HTMLButtonElement): Promise<void> {
  button.focus();
  await userEvent.keyboard("{Enter}");
}

async function ask(chat: Chat, message: string, replies: number): Promise<void> {
  await userEvent.type(box(chat), `${message}{Enter}`);
  await until(() => assistantCount(chat) >= replies && chat.panel.dataset.busy === undefined, 3000, "the reply");
}

describe("read-aloud", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  // ---------- R-TTS-1: offered only with a speaker, on finished replies ----------
  it("without a speaker no message has a read-aloud control (R-TTS-1)", async () => {
    const chat = await renderChat({ adapter: mockAdapter([text("Your order is placed.")]) });
    await ask(chat, "order it", 1);
    expect(chat.part("readAloud")).toBeNull();
  });

  it("with a speaker a finished reply has a named button; the person's own message has none (R-TTS-1)", async () => {
    const speaker = mockSpeaker();
    const chat = await renderChat({ adapter: mockAdapter([text("Your order is placed.")]), props: { speaker } });
    await ask(chat, "order it", 1);
    await until(() => buttons(chat).length === 1);
    expect(buttons(chat)[0]!.getAttribute("aria-label")).toBe("Read aloud");
    // the tooltip (no `title`: it never shows on focus or touch) says the voice is generated
    expect(buttons(chat)[0]!.hasAttribute("title")).toBe(false);
    // React Aria shows a tooltip on hover only after a pointer interaction (the message was typed): a click first
    await userEvent.click(buttons(chat)[0]!.closest('[data-wa-part="message"]')!, { position: { x: 4, y: 4 } });
    await userEvent.hover(buttons(chat)[0]!);
    await until(() => /Generated voice/.test(document.querySelector('[role="tooltip"]')?.textContent ?? ""), 2000, "the tooltip");
    // inside the chat (its tokens apply) and on screen: overlays render into the full-viewport `overlays` layer
    const tip = document.querySelector<HTMLElement>('[role="tooltip"]')!;
    expect(tip.closest('[data-wa-part="overlays"]')?.closest(".wa-chat")).not.toBeNull();
    const r = tip.getBoundingClientRect();
    expect(r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight).toBe(true);
    // its words fit inside it on one line: a max-width that resolved to a spacing step once squeezed it to its padding
    expect(tip.scrollWidth <= tip.clientWidth && r.height < 40).toBe(true);
    // the button belongs to its reply: tucked under the bubble, its box starting just before the bubble's edge
    const button = buttons(chat)[0]!.getBoundingClientRect();
    const bubble = buttons(chat)[0]!
      .closest('[data-wa-part="messageBody"]')!
      .querySelector('[data-wa-part="bubble"]')!
      .getBoundingClientRect();
    expect(Math.round(button.top - bubble.bottom)).toBe(2);
    expect(Math.round(bubble.left - button.left)).toBe(4);
    await userEvent.unhover(buttons(chat)[0]!);
    expect(buttons(chat)[0]!.closest('[data-wa-part="message"]')?.getAttribute("data-role")).toBe("assistant");
  });

  // ---------- R-TTS-9: never on its own ----------
  it("a reply that arrives is not spoken, and no audio is made, until the person presses (R-TTS-9)", async () => {
    const speaker = mockSpeaker();
    const chat = await renderChat({ adapter: mockAdapter([text("Here you go.")]), props: { speaker } });
    await ask(chat, "hi", 1);
    await new Promise((r) => setTimeout(r, 50));
    expect(speaker.speeches).toHaveLength(0);
    expect(speaker.playbacks).toHaveLength(0);
  });

  // ---------- R-TTS-3: only the reply's words ----------
  it("speaks the reply's text only, never the tool card before it (R-TTS-3)", async () => {
    const tool = uniqueName("place_order");
    const off = registerWebTool(defineWebTool({ id: tool, description: "Place the order.", execute: () => "Order 1042 placed." }));
    try {
      const speaker = mockSpeaker();
      const chat = await renderChat({ adapter: mockAdapter([toolCall(tool), text("Your order is placed.")]), props: { speaker } });
      await ask(chat, "order it", 1);
      await until(() => buttons(chat).length === 1);
      await userEvent.click(buttons(chat)[0]!);
      await until(() => speaker.spoken.length === 1);
      expect(speaker.spoken).toEqual(["Your order is placed."]);
    } finally {
      off();
    }
  });

  it("a message with only tool calls (or reasoning) has nothing to read (R-TTS-3)", () => {
    const toolOnly: AgentMessage = {
      id: "m1",
      role: "assistant",
      parts: [{ type: "tool", id: "t1", name: "place_order", input: {}, state: "done" } as AgentMessage["parts"][number]],
    };
    const thinking: AgentMessage = { id: "m2", role: "assistant", parts: [{ type: "reasoning", text: "Let me think." }] };
    expect(canReadAloud(toolOnly)).toBe(false);
    expect(canReadAloud(thinking)).toBe(false);
    expect(spokenText({ id: "m3", role: "assistant", parts: [...thinking.parts, { type: "text", text: "Done." }] })).toBe("Done.");
  });

  // ---------- R-TTS-2 and R-TTS-10: one at a time, stop, visible and announced ----------
  it("plays on the press, shows and says it, and stops at once on the second press (R-TTS-2, R-TTS-10)", async () => {
    const speaker = mockSpeaker({ sentenceMs: 400 });
    const chat = await renderChat({ adapter: mockAdapter([text("One. Two. Three.")]), props: { speaker } });
    await ask(chat, "count", 1);
    await until(() => buttons(chat).length === 1);
    const button = buttons(chat)[0]!;
    await userEvent.click(button);
    await until(() => button.dataset.state === "playing");
    // one name, pressed while it reads (never a changing name *and* pressed: UX review V1)
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.getAttribute("aria-label")).toBe("Read aloud");
    expect(chat.panel.textContent).toContain("Reading aloud…");

    await userEvent.click(button);
    await until(() => button.dataset.state === "idle");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(speaker.speeches[0]!.interrupted).toBe(true);
    expect(speaker.speeches[0]!.sentences.length).toBeLessThan(3);
    expect(chat.panel.textContent).toContain("Stopped reading.");
  });

  it("works from the keyboard (R-TTS-10)", async () => {
    const speaker = mockSpeaker({ sentenceMs: 200 });
    const chat = await renderChat({ adapter: mockAdapter([text("Hello there.")]), props: { speaker } });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    buttons(chat)[0]!.focus();
    await userEvent.keyboard("{Enter}");
    await until(() => speaker.speeches.length === 1);
  });

  it("another message's press stops the first and reads the second (R-TTS-2)", async () => {
    const speaker = mockSpeaker({ sentenceMs: 400 });
    const chat = await renderChat({ adapter: mockAdapter([text("First reply. Still first."), text("Second reply.")]), props: { speaker } });
    await ask(chat, "one", 1);
    await ask(chat, "two", 2);
    await until(() => buttons(chat).length === 2);
    const [first, second] = buttons(chat);
    await userEvent.click(first!);
    await until(() => first!.dataset.state === "playing");
    await userEvent.click(second!);
    await until(() => second!.dataset.state !== "idle");
    expect(first!.dataset.state).toBe("idle");
    expect(speaker.speeches[0]!.interrupted).toBe(true);
    await until(() => speaker.spoken.length === 2);
    expect(speaker.spoken[1]).toBe("Second reply.");
  });

  it("sending a message stops it (R-TTS-2)", async () => {
    const speaker = mockSpeaker({ sentenceMs: 1000 });
    const chat = await renderChat({ adapter: mockAdapter([text("A long reply. With more."), text("Next.")]), props: { speaker } });
    await ask(chat, "one", 1);
    await until(() => buttons(chat).length === 1);
    await userEvent.click(buttons(chat)[0]!);
    await until(() => buttons(chat)[0]!.dataset.state === "playing");
    await userEvent.type(box(chat), "two{Enter}");
    await until(() => speaker.speeches[0]!.interrupted);
    expect(buttons(chat)[0]!.dataset.state).toBe("idle");
  });

  it("closing the chat stops it (R-TTS-2)", async () => {
    const speaker = mockSpeaker({ sentenceMs: 1000 });
    const chat = await renderChat({ adapter: mockAdapter([text("A long reply. With more.")]), props: { speaker } });
    await ask(chat, "one", 1);
    await until(() => buttons(chat).length === 1);
    await userEvent.click(buttons(chat)[0]!);
    await until(() => buttons(chat)[0]!.dataset.state === "playing");
    // the launcher hides while the panel is open: the panel's own close button closes it
    await userEvent.click(chat.part("close")!);
    await until(() => speaker.speeches[0]!.interrupted);
    expect(speaker.playbacks[0]!.stops).toBeGreaterThan(0);
  });

  // ---------- R-TTS-6: an on-device voice is downloaded only after the person agrees ----------
  it("offers the voice's download with its size and fetches nothing until the person agrees (R-TTS-6)", async () => {
    const speaker = mockSpeaker({ status: { state: "needs-download", bytes: 398_600_000 } });
    const chat = await renderChat({ adapter: mockAdapter([text("Hello.")]), props: { speaker } });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    await userEvent.click(buttons(chat)[0]!);
    await until(() => chat.part("downloadCard") !== null);
    expect(chat.part("downloadCard")?.textContent).toMatch(/399|398/);
    expect(speaker.prepares).toBe(0);
    expect(speaker.speeches).toHaveLength(0);

    await userEvent.click(chat.part("downloadButton")!);
    await until(() => speaker.prepares === 1);
    await until(() => speaker.status!().state === "ready");
    // ready is not a press: nothing is read until the person presses again (R-TTS-9)
    await new Promise((r) => setTimeout(r, 50));
    expect(speaker.speeches).toHaveLength(0);
    await userEvent.click(buttons(chat)[0]!);
    await until(() => speaker.spoken.length === 1);
  });

  it("the offer says its size once, and Not now closes it with focus back on the button (UX review S9)", async () => {
    const speaker = mockSpeaker({ status: { state: "needs-download", bytes: 398_600_000 } });
    const chat = await renderChat({ adapter: mockAdapter([text("Hello.")]), props: { speaker } });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    buttons(chat)[0]!.focus();
    await userEvent.keyboard("{Enter}");
    await until(() => chat.part("downloadCard") !== null);
    const card = chat.part("downloadCard")!;
    const size = card.querySelector('[data-wa-part="downloadTitle"]')!.textContent!.match(/\d[\d.,]*\s*MB/)?.[0];
    expect(size).toBeDefined();
    expect(card.textContent!.split(size!).length - 1).toBe(1);
    const notNow = card.querySelector<HTMLElement>('[data-action="dismiss"]')!;
    expect(notNow.textContent).toBe("Not now");
    await userEvent.click(notNow);
    await until(() => chat.part("downloadCard") === null, 2000, "the card gone");
    await until(() => document.activeElement === buttons(chat)[0], 2000, "focus back on Read aloud");
    expect(speaker.prepares).toBe(0);
  });

  it("a voice already on the device loads without asking, worded as loading (R-TTS-6)", async () => {
    const speaker = mockSpeaker({
      status: { state: "needs-download", bytes: 398_600_000 },
      models: [{ id: "supertonic-3", label: "Supertonic 3", brief: "On-device voice.", cached: true, selected: true }],
    });
    const chat = await renderChat({ adapter: mockAdapter([text("Hello.")]), props: { speaker } });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    await userEvent.click(buttons(chat)[0]!);
    await until(() => speaker.spoken.length === 1);
    expect(speaker.prepares).toBe(1);
    expect(chat.panel.textContent).not.toMatch(/Download a voice/);
  });

  // ---------- R-TTS-5 in the chat: a language no voice speaks ----------
  it("on an Arabic page, an English-only speaker says why, in Arabic, and speaks nothing", async () => {
    const speaker = mockSpeaker({ languages: ["en"] });
    const chat = await renderChat({ adapter: mockAdapter([text("مرحبا.")]), props: { speaker, locale: "ar" } });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    expect(buttons(chat)[0]!.getAttribute("aria-disabled")).toBe("true");
    await press(buttons(chat)[0]!);
    await until(() => chat.part("readAloudStatus") !== null);
    expect(chat.part("readAloudStatus")?.textContent).toMatch(/العربية/);
    expect(speaker.speeches).toHaveLength(0);
  });

  it("every word it shows comes from the catalog (the sentinel)", async () => {
    const speaker = mockSpeaker({ languages: ["fr"] });
    const chat = await renderChat({ adapter: mockAdapter([text("Reply.")]), props: { speaker }, sentinel: true });
    await ask(chat, "hi", 1);
    await until(() => buttons(chat).length === 1);
    await press(buttons(chat)[0]!);
    await until(() => chat.part("readAloudStatus") !== null);
    expect(chat.part("readAloud")).not.toBeNull();
    await expect(chat).toHaveNoHardcodedText({ allow: ["Reply.", "hi"] });
  });
});
