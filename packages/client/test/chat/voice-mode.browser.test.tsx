/**
 * Voice mode in `<AgentChat voice>` (9.1; R-VOICE-1, R-VOICE-2, R-VOICE-6, R-VOICE-12): the press starts it and
 * nothing before it does, the four states and mute in words, the level (none under reduced motion), Escape and
 * closing end it with the conversation kept, why it ended, one consent for every model, the reply the person talked
 * over marked "cut short", and one microphone and one speaker at a time: voice mode stops dictation and read-aloud,
 * and neither is offered while it runs. `mockVoice` stands in for the engine (the cascade's own run through the chat
 * is in `packages/client/test/voice/cascade.chat.browser.test.ts`).
 */
import type { ModelChoice } from "../../src";
import { test, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockSpeaker, mockTranscriber, mockVoice, type RenderedChat, renderChat, text } from "../../src/testing";
import { describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";

const button = (chat: RenderedChat) => chat.part("voiceButton")!;
/** A session runs: the control holds the orb and End (Start and End are plain buttons, never `aria-pressed`). */
const pressed = (chat: RenderedChat) => chat.part("voice")?.hasAttribute("data-active") ?? false;
const bubbles = (chat: RenderedChat) => chat.parts("message").map((el) => [el.dataset.role, el.textContent ?? ""] as const);

/** Render with `voice` and press its button like the person would. */
async function started(voice: ReturnType<typeof mockVoice>, extra: Parameters<typeof renderChat>[0] = {}): Promise<RenderedChat> {
  const chat = await renderChat({ ...extra, props: { ...extra.props, voice } });
  await userEvent.click(button(chat));
  await until(() => pressed(chat), 2000, "voice mode on");
  return chat;
}

describe("voice mode in the chat", () => {
  test("no engine, no button; with one, nothing starts before the press", async () => {
    const plain = await renderChat();
    expect(plain.part("voiceButton")).toBeNull();
    plain.unmount();

    const voice = mockVoice([]);
    const chat = await renderChat({ props: { voice } });
    expect(button(chat).getAttribute("aria-label")).toBe("Start voice mode");
    expect(pressed(chat)).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(voice.sessions).toHaveLength(0);
    await userEvent.click(button(chat));
    await until(() => voice.sessions.length === 1, 2000, "the session");
    expect(button(chat).getAttribute("aria-label")).toBe("End voice mode");
    // End is a plain button: "End voice mode, toggle button, pressed" would be confusing (UX review V2)
    expect(button(chat).hasAttribute("aria-pressed")).toBe(false);
  });

  test("no button while the chat cannot answer: no download is offered for a session that would fail (UX review S10)", async () => {
    const voice = mockVoice([]);
    const unavailable = {
      id: "off",
      label: "Off",
      status: () => ({ state: "unavailable" as const, reason: "Chat isn't configured on this site." }),
      async *run() {},
    };
    const chat = await renderChat({ adapter: unavailable, props: { voice } });
    expect(chat.part("voiceButton")).toBeNull();
    expect(voice.sessions).toHaveLength(0);
  });

  test("focus moves from Start to End when a session starts, and back to Start when it ends (UX review V8)", async () => {
    const voice = mockVoice([{ wait: 10_000 }]);
    const chat = await renderChat({ props: { voice } });
    const start = button(chat);
    start.focus();
    await userEvent.keyboard("{Enter}");
    await until(() => pressed(chat), 2000, "voice mode on");
    // Start left the page: focus is on End, never on the body
    await until(() => document.activeElement === button(chat), 2000, "focus on End");
    expect(button(chat)).not.toBe(start);
    expect(button(chat).getAttribute("aria-label")).toBe("End voice mode");

    await userEvent.keyboard("{Enter}");
    await until(() => !pressed(chat), 2000, "voice mode off");
    await until(() => document.activeElement === button(chat), 2000, "focus back on Start");
    expect(button(chat).getAttribute("aria-label")).toBe("Start voice mode");
    expect(document.activeElement).not.toBe(document.body);
  });

  test("a focus outside the control is left alone when the session ends on its own", async () => {
    const voice = mockVoice([{ wait: 300 }, { end: "idle" }]);
    const chat = await renderChat({ props: { voice } });
    await userEvent.click(button(chat));
    await until(() => pressed(chat), 2000, "voice mode on");
    const close = chat.part("close")!;
    close.focus();
    await until(() => !pressed(chat), 3000, "voice mode off");
    expect(document.activeElement).toBe(close);
  });

  test("says its state in words, mutes, and writes both sides' words as the conversation", async () => {
    const voice = mockVoice([{ say: "what is in my cart" }, { reply: "Two mugs." }, { wait: 30 }]);
    const chat = await started(voice);
    await voice.lastSession!.played;
    await until(() => bubbles(chat).length === 2, 2000, "two messages");
    expect(bubbles(chat)[0]).toEqual(["user", expect.stringContaining("what is in my cart")]);
    expect(bubbles(chat)[1]).toEqual(["assistant", expect.stringContaining("Two mugs.")]);
    await until(() => chat.part("voiceState")?.textContent === "Listening", 2000, "listening");

    await userEvent.click(chat.part("voiceMute")!);
    await until(() => chat.part("voiceMute")?.getAttribute("aria-pressed") === "true", 1000, "muted");
    expect(chat.part("voiceState")?.textContent).toBe("Muted");
    // one name, pressed while muted (UX review V1)
    expect(chat.part("voiceMute")?.getAttribute("aria-label")).toBe("Mute microphone");
    expect(voice.lastSession!.session.snapshot().muted).toBe(true);
  });

  test("Escape ends it and keeps the conversation; the person's own end says nothing", async () => {
    const voice = mockVoice([{ say: "hello" }, { reply: "Hi." }]);
    const chat = await started(voice);
    await voice.lastSession!.played;
    await userEvent.keyboard("{Escape}");
    await until(() => !pressed(chat), 2000, "voice mode off");
    expect(await voice.lastSession!.session.ended).toEqual({ reason: "user" });
    // Escape ended voice mode, not the chat
    expect(chat.panel.hidden).toBe(false);
    expect(bubbles(chat)).toHaveLength(2);
    expect(chat.part("voiceStatus")).toBeNull();
  });

  test("closing the chat ends it", async () => {
    const voice = mockVoice([]);
    const chat = await started(voice);
    await userEvent.click(chat.part("close")!);
    expect(await voice.lastSession!.session.ended).toEqual({ reason: "closed" });
  });

  test("says why a session ended on its own, with the button to start again", async () => {
    const voice = mockVoice([{ end: "idle" }]);
    // it ends at once, possibly before "on" is ever rendered: wait for the words, not the pressed state
    const chat = await renderChat({ props: { voice } });
    await userEvent.click(button(chat));
    await until(() => !!chat.part("voiceStatus"), 2000, "the end said");
    expect(pressed(chat)).toBe(false);
    expect(chat.part("voiceStatus")?.textContent).toBe("Voice mode ended after a minute of silence.");
    expect(chat.part("voiceStatus")?.getAttribute("role")).toBe("alert");
    await userEvent.click(button(chat));
    await until(() => voice.sessions.length === 2, 2000, "a second session");
  });

  test("why it ended goes away once the person clicks elsewhere or presses Escape", async () => {
    const voice = mockVoice([{ end: "agent" }]);
    const chat = await renderChat({ props: { voice } });
    await userEvent.click(button(chat));
    await until(() => !!chat.part("voiceStatus"), 2000, "the end said");
    expect(chat.part("voiceStatus")?.textContent).toBe("Voice mode ended: the assistant ended the call.");
    await userEvent.click(chat.part("input")!);
    await until(() => !chat.part("voiceStatus"), 2000, "a click elsewhere clears it");
    expect(chat.part("announcer")?.textContent).toBe("");

    await userEvent.click(button(chat));
    await until(() => !!chat.part("voiceStatus") && voice.sessions.length === 2, 2000, "the second end said");
    await userEvent.keyboard("{Escape}");
    await until(() => !chat.part("voiceStatus"), 2000, "Escape clears it");
  });

  test("shows no moving level under reduced motion", async () => {
    const chat = await started(mockVoice([{ state: "listening" }, { wait: 200 }]));
    await until(() => button(chat).dataset.state === "listening", 2000, "listening");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    expect(chat.part("voiceLevel")!.style.getPropertyValue("--wa-chat-mic-level")).toBe("");
  });

  test("a reply the person talked over is marked cut short", async () => {
    // `bargeIn` cuts the step just before it: the reply
    const voice = mockVoice([{ say: "tell me everything" }, { reply: "Well, first of all there is" }, { bargeIn: true }]);
    const chat = await started(voice);
    await voice.lastSession!.played;
    await until(() => !!chat.part("cutShort"), 2000, "the mark");
    expect(chat.part("cutShort")!.textContent).toBe("Cut short");
    expect(chat.part("cutShort")!.closest<HTMLElement>('[data-wa-part="message"]')!.dataset.role).toBe("assistant");
  });

  test("asks once for every model the engine downloads, and starts nothing before the person agrees", async () => {
    const models: ModelChoice[] = [
      { id: "whisper-base", label: "Whisper base", brief: "Speech to text", bytes: 77_000_000, cached: false, selected: true },
      { id: "supertonic-3", label: "Supertonic 3", brief: "A voice", bytes: 398_000_000, cached: false, selected: true },
    ];
    const voice = Object.assign(mockVoice([], { status: { state: "needs-download", bytes: 475_000_000 } }), {
      downloads: () => models,
    });
    const chat = await renderChat({ props: { voice } });
    await userEvent.click(button(chat));
    await until(() => chat.parts("downloadCard").length === 1, 2000, "the offer");
    const card = chat.part("downloadCard")!;
    expect(card.textContent).toContain("Whisper base");
    expect(card.textContent).toContain("Supertonic 3");
    expect(voice.prepares).toBe(0);
    expect(voice.sessions).toHaveLength(0);
    await userEvent.click(card.querySelector<HTMLElement>('[data-action="start"]')!);
    await until(() => voice.status!().state === "ready", 2000, "downloaded");
    expect(voice.prepares).toBe(1);
    // the microphone is asked for in a press: one more
    expect(voice.sessions).toHaveLength(0);
    await userEvent.click(button(chat));
    await until(() => voice.sessions.length === 1, 2000, "started");
  });

  // ---------- review fixes ----------

  test("a model already on the device loads in the press, with no offer", async () => {
    const voice = Object.assign(mockVoice([], { status: { state: "needs-download" } }), {
      models: (): ModelChoice[] => [{ id: "cascade", label: "Voice mode", brief: "", cached: true, selected: true }],
      downloads: (): ModelChoice[] => [],
    });
    const chat = await renderChat({ props: { voice } });
    await userEvent.click(button(chat));
    await until(() => voice.prepares === 1, 2000, "loading from the device");
    expect(chat.parts("downloadCard")).toHaveLength(0);
    await until(() => voice.sessions.length === 1, 2000, "started");
  });

  test("Escape on the page is the page's: it neither ends voice mode nor stops reaching the page", async () => {
    const voice = mockVoice([{ wait: 2000 }]);
    const chat = await started(voice);
    const outside = document.createElement("button");
    outside.textContent = "Page button";
    document.body.append(outside);
    let heard = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") heard++;
    };
    window.addEventListener("keydown", onKey);
    try {
      outside.focus();
      await userEvent.keyboard("{Escape}");
      expect(heard).toBe(1);
      await new Promise((r) => setTimeout(r, 50));
      expect(pressed(chat)).toBe(true);
      // from inside the chat it ends voice mode
      button(chat).focus();
      await userEvent.keyboard("{Escape}");
      await until(() => !pressed(chat), 2000, "voice mode off");
    } finally {
      window.removeEventListener("keydown", onKey);
      outside.remove();
    }
  });

  test("a new conversation ends voice mode, so the old reply is not said on", async () => {
    const voice = mockVoice([{ say: "hello" }, { reply: "Hi." }, { wait: 2000 }]);
    const chat = await started(voice);
    await until(() => bubbles(chat).length === 2, 2000, "two messages");
    await userEvent.click(chat.part("newChat")!);
    expect(await voice.lastSession!.session.ended).toEqual({ reason: "closed" });
    expect(bubbles(chat)).toHaveLength(0);
  });
});

describe("one microphone and one speaker at a time", () => {
  test("starting voice mode stops dictation, and the microphone button is gone until it ends", async () => {
    const transcriber = mockTranscriber([]);
    const voice = mockVoice([]);
    const chat = await renderChat({ props: { voice, transcriber } });
    await userEvent.click(chat.part("micButton")!);
    await until(() => transcriber.microphoneOpen, 2000, "dictating");
    await userEvent.click(button(chat));
    await until(() => pressed(chat), 2000, "voice mode on");
    await until(() => !transcriber.microphoneOpen, 2000, "dictation stopped");
    expect(chat.part("micButton")).toBeNull();
    await userEvent.click(button(chat));
    await until(() => !pressed(chat), 2000, "voice mode off");
    expect(chat.part("micButton")).not.toBeNull();
    expect(transcriber.microphoneOpens).toBe(1);
  });

  test("starting voice mode stops read-aloud, and no reply can be read aloud until it ends", async () => {
    const speaker = mockSpeaker({ sentenceMs: 300 });
    const voice = mockVoice([]);
    const adapter = mockAdapter([text("A reply to read. With two sentences.")]);
    const chat = await renderChat({ adapter, props: { voice, speaker } });
    await userEvent.type(chat.panel.querySelector("textarea")!, "hi{Enter}");
    await until(() => !!chat.part("readAloudButton"), 3000, "the speaker button");
    await userEvent.click(chat.part("readAloudButton")!);
    await until(() => speaker.playbacks[0]?.playing() ?? false, 2000, "reading");
    await userEvent.click(button(chat));
    await until(() => pressed(chat), 2000, "voice mode on");
    expect(speaker.playbacks[0]!.playing()).toBe(false);
    expect(chat.part("readAloudButton")).toBeNull();
    await userEvent.click(button(chat));
    await until(() => !pressed(chat), 2000, "voice mode off");
    expect(chat.part("readAloudButton")).not.toBeNull();
  });

  // no-hardcoded-strings.browser.test.tsx walks the chat without an engine: its voice parts are checked here
  test("its strings all come from the catalog, and every voice part renders (sentinel)", async () => {
    const voice = mockVoice([{ say: "tell me everything" }, { reply: "Well, first of all there is" }, { bargeIn: true }, { wait: 30 }]);
    const chat = await started(voice, { sentinel: true });
    const seen = new Set<string>();
    const look = () => {
      // the person's and the model's own words (the reply as far as it got before the person talked over it)
      expect(chat).toHaveNoHardcodedText({ allow: ["tell me everything", /Well,(?: first)?(?: of)?(?: all)?(?: there)?(?: is)?/g] });
      for (const el of chat.host.querySelectorAll("[data-wa-part]")) seen.add(el.getAttribute("data-wa-part")!);
    };
    look();
    await voice.lastSession!.played;
    await until(() => !!chat.part("cutShort"), 2000, "the mark");
    look();
    await userEvent.click(chat.part("voiceMute")!);
    await until(() => chat.part("voiceMute")?.getAttribute("aria-pressed") === "true", 1000, "muted");
    look();
    await userEvent.click(button(chat));
    await until(() => !pressed(chat), 2000, "voice mode off");
    chat.unmount();

    const ended = await renderChat({ sentinel: true, props: { voice: mockVoice([{ end: "idle" }]) } });
    await userEvent.click(button(ended));
    await until(() => !!ended.part("voiceStatus"), 2000, "the end said");
    expect(ended).toHaveNoHardcodedText();
    for (const el of ended.host.querySelectorAll("[data-wa-part]")) seen.add(el.getAttribute("data-wa-part")!);
    expect(
      ["voice", "voiceButton", "voiceLevel", "voiceState", "voiceMute", "voiceStatus", "cutShort"].filter((p) => !seen.has(p)),
    ).toEqual([]);
  });
});
