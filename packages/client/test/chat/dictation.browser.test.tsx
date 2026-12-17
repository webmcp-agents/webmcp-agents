/**
 * Dictation in the chat (group 7: R-STT-1, R-STT-2, R-STT-3, R-STT-4, R-STT-5, R-STT-10, task 7.3's language checks),
 * on the testing kit's `mockTranscriber`: no microphone, no model, no network.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";
import type { MicButtonProps } from "../../src/chat/components/MicButton";
import type { PartProps } from "../../src/chat/customize/types";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockTranscriber, renderChat } from "../../src/testing";

const mic = (chat: { part(name: string): HTMLElement | null }) => chat.part("micButton") as HTMLButtonElement;
const box = (chat: { panel: HTMLElement }) => chat.panel.querySelector("textarea") as HTMLTextAreaElement;
/** The microphone's own live region: the chat has several `announcer` parts (its own, read-aloud's, this one). */
const micAnnouncer = (chat: { part(name: string): HTMLElement | null }) => chat.part("mic")?.querySelector('[data-wa-part="announcer"]');

describe("dictation", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("asks for the microphone only on the press (R-STT-4)", async () => {
    const transcriber = mockTranscriber();
    const chat = await renderChat({ props: { transcriber } });
    expect(mic(chat)).not.toBeNull();
    expect(transcriber.microphoneOpens).toBe(0);
    await userEvent.click(mic(chat));
    await until(() => transcriber.microphoneOpens === 1);
  });

  it("puts dictated text at the caret, partial replaced by final (R-STT-1, R-STT-2)", async () => {
    const transcriber = mockTranscriber(["add two mugs"]);
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.type(box(chat), "Please ");
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "Please add two mugs");
    expect(mic(chat).getAttribute("aria-pressed")).toBe("true");
    expect(micAnnouncer(chat)?.textContent).toBe("Listening…");
  });

  it("stops on the same press, keeps the text and releases the microphone (R-STT-3)", async () => {
    const transcriber = mockTranscriber(["hello there"]);
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "hello there");
    await userEvent.click(mic(chat));
    await until(() => mic(chat).getAttribute("aria-pressed") === "false");
    expect(transcriber.microphoneOpen).toBe(false);
    expect(transcriber.listens[0]?.signal.aborted).toBe(true);
    expect(box(chat).value).toBe("hello there");
    expect(micAnnouncer(chat)?.textContent).toMatch(/Stopped/);
  });

  it("discards with Escape, back to what the box held (R-STT-2)", async () => {
    const transcriber = mockTranscriber(["something else"]);
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.type(box(chat), "Keep me");
    await userEvent.click(mic(chat));
    await until(() => box(chat).value.includes("something else"));
    await userEvent.keyboard("{Escape}");
    await until(() => !transcriber.microphoneOpen);
    expect(box(chat).value).toBe("Keep me");
  });

  it("stops when the chat closes and when it unmounts (R-STT-3)", async () => {
    const transcriber = mockTranscriber();
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => transcriber.microphoneOpen);
    // the panel's own Close: at the test's width the open panel covers the launcher
    await userEvent.click(chat.part("close")!);
    await until(() => !transcriber.microphoneOpen);

    const again = mockTranscriber();
    const second = await renderChat({ props: { transcriber: again } });
    await userEvent.click(mic(second));
    await until(() => again.microphoneOpen);
    second.unmount();
    await until(() => !again.microphoneOpen);
  });

  it("sends nothing to the agent while dictating: the person sends it (R-STT-1)", async () => {
    const adapter = mockAdapter([]);
    const transcriber = mockTranscriber(["check my order"]);
    const chat = await renderChat({ adapter, props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "check my order");
    expect(adapter.requests).toHaveLength(0);
  });

  it("offers the model's download first and fetches nothing until the person agrees (R-STT-5)", async () => {
    const transcriber = mockTranscriber([], { status: { state: "needs-download", bytes: 77_000_000 } });
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => chat.part("downloadCard") !== null);
    expect(chat.part("downloadCard")?.textContent).toMatch(/77/);
    expect(transcriber.prepares).toBe(0);
    expect(transcriber.microphoneOpens).toBe(0);
  });

  it("on an Arabic page, an English-only transcriber says why, in Arabic, and opens nothing (R-STT-8)", async () => {
    const transcriber = mockTranscriber([], { languages: ["en"], label: "Whisper base" });
    const chat = await renderChat({ props: { transcriber, locale: "ar" } });
    expect(mic(chat).getAttribute("aria-disabled")).toBe("true");
    // still a real press: Playwright treats aria-disabled as disabled and would wait for it to be enabled
    await userEvent.click(mic(chat), { force: true });
    await until(() => chat.part("micStatus") !== null);
    const alert = chat.part("micStatus");
    expect(alert?.textContent).toMatch(/Whisper base/);
    expect(alert?.textContent).toMatch(/العربية/);
    expect(transcriber.microphoneOpens).toBe(0);
  });

  it("on an Arabic page, a multilingual transcriber dictates in Arabic (R-STT-8)", async () => {
    const transcriber = mockTranscriber(["أضف كوبين"], { languages: ["en", "ar", "es"] });
    const chat = await renderChat({ props: { transcriber, locale: "ar" } });
    await until(() => transcriber.language === "ar");
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "أضف كوبين");
    expect(transcriber.listens[0]?.language).toBe("ar");
  });

  it("follows the app's voiceLanguage over the chat's locale", async () => {
    const transcriber = mockTranscriber([], { languages: ["en"] });
    const chat = await renderChat({ props: { transcriber, voiceLanguage: "es" } });
    await until(() => transcriber.language === "es");
    expect(mic(chat).getAttribute("aria-disabled")).toBe("true");
  });

  it("dictates while a reply is still streaming (R-STT-1)", async () => {
    let finish!: () => void;
    const held = new Promise<void>((resolve) => (finish = resolve));
    const adapter = mockAdapter(async function* () {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Working on it" };
      await held;
      yield { type: "finish", reason: "stop" };
    });
    const transcriber = mockTranscriber(["and add a lid"]);
    const chat = await renderChat({ adapter, props: { transcriber } });
    await userEvent.type(box(chat), "Find mugs{Enter}");
    await until(() => chat.panel.textContent?.includes("Working on it") ?? false);
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "and add a lid");
    finish();
  });

  it("is replaceable: components.MicButton gets the state and the press (R-STT-10)", async () => {
    const seen: MicButtonProps[] = [];
    // biome-ignore lint/correctness/noComponentHookFactories: the test's own MicButton records into this test's `seen`
    function MyMic(props: MicButtonProps & PartProps) {
      seen.push(props);
      return (
        <button type="button" {...props.partProps} className="my-mic" onClick={props.toggle} aria-label={props.label}>
          {props.state}
        </button>
      );
    }
    const transcriber = mockTranscriber();
    const chat = await renderChat({ props: { transcriber, components: { MicButton: MyMic } } });
    const button = chat.host.querySelector<HTMLButtonElement>(".my-mic")!;
    expect(button.textContent).toBe("idle");
    await userEvent.click(button);
    await until(() => button.textContent === "listening");
    expect(seen.at(-1)?.label).toBeTruthy();
  });

  it("has no hard-coded text in any dictation state (sentinel)", async () => {
    const transcriber = mockTranscriber(["hello"]);
    const chat = await renderChat({ sentinel: true, props: { transcriber } });
    expect(chat).toHaveNoHardcodedText();
    await userEvent.click(mic(chat));
    await until(() => box(chat).value === "hello");
    // the dictated words are the person's own, not the chat's
    expect(chat).toHaveNoHardcodedText({ allow: ["hello"] });
    await userEvent.click(mic(chat));
    await until(() => mic(chat).getAttribute("aria-pressed") === "false");
    expect(chat).toHaveNoHardcodedText({ allow: ["hello"] });
  });

  it("Send while dictating stops, waits for the last words, and sends all of them", async () => {
    // before: the message went out without the last phrase, which then reappeared in the emptied box
    const transcriber = mockTranscriber(["add two mugs"], { stepMs: 80 });
    const adapter = mockAdapter([]);
    const chat = await renderChat({ adapter, props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => box(chat).value.startsWith("add"));
    await userEvent.type(box(chat), "{Enter}");
    await until(() => mic(chat).getAttribute("aria-pressed") === "false");
    await until(() => adapter.requests.length === 1);
    const sent = JSON.stringify(adapter.requests[0]);
    expect(sent).toContain("add two mugs");
    await until(() => box(chat).value === "");
  });

  it("says so when a dictation heard nothing at all", async () => {
    const transcriber = mockTranscriber();
    const chat = await renderChat({ props: { transcriber } });
    await userEvent.click(mic(chat));
    await until(() => transcriber.microphoneOpen);
    await userEvent.click(mic(chat));
    await until(() => (chat.panel.textContent ?? "").includes("I didn't catch anything"));
  });
});
