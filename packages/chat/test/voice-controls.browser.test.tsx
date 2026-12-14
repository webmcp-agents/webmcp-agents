/**
 * The voice controls outside `<AgentChat>` (task 2.7, R-CUSTOM-2): `MicButton`, `ReadAloud` and `VoiceControl` show
 * their own download card (naming the model from the controls) and finish the download through it; the props helpers
 * take one options object; the old positional helpers and the `*Download` components still work and warn once in
 * development.
 */
import { DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { until } from "@webmcp-agents/testing";
import { mockAdapter, mockSpeaker, mockTranscriber, mockVoice } from "@webmcp-agents/testing/chat";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../src/styles/chat.css";
import { DictationDownload, MicButton, micButtonProps } from "../src/components/MicButton";
import { ReadAloud, ReadAloudDownload, readAloudProps } from "../src/components/ReadAloud";
import { VoiceControl, VoiceModeDownload, voiceControlProps } from "../src/components/VoiceControl";
import { createTranslator } from "../src/customize/translate";
import { useAgentChat } from "../src/session/use-agent-chat";
import type { AgentMessage, Speaker, Transcriber, VoiceEngine } from "../src/types";
import { type ReadAloudControls, useReadAloud } from "../src/voice/read-aloud";
import { type DictationControls, useDictation } from "../src/voice/use-dictation";
import { useVoiceMode, type VoiceModeControls } from "../src/voice/voice-mode/use-voice-mode";

const needsDownload = { status: { state: "needs-download" as const, bytes: 77_000_000 }, download: [0.5] };
const t = createTranslator();
const part = (name: string) => document.querySelector<HTMLElement>(`[data-wa-part="${name}"]`);
const startButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-wa-part="downloadButton"]')].find((b) => b.textContent === "Download");

let dictation: DictationControls;
let read: ReadAloudControls;
let voice: VoiceModeControls;

function Dictation({ transcriber, legacy }: { transcriber: Transcriber; legacy?: boolean }) {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false });
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  dictation = useDictation({ chat, transcriber, value, setValue, inputRef });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      <textarea ref={inputRef} aria-label="Message" value={value} onChange={(e) => setValue(e.target.value)} />
      <MicButton dictation={dictation} downloadCard={!legacy} />
      {legacy && <DictationDownload dictation={dictation} />}
    </div>
  );
}

const messages: AgentMessage[] = [
  { id: "a1", role: "assistant", parts: [{ type: "text", text: "Your order is placed." }] },
  { id: "a2", role: "assistant", parts: [{ type: "text", text: "Anything else?" }] },
];

function Reading({ speaker, legacy }: { speaker: Speaker; legacy?: boolean }) {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false });
  read = useReadAloud({ chat, speaker });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      {messages.map((m) => (
        <div key={m.id} data-testid={m.id}>
          <ReadAloud read={read} message={m} downloadCard={!legacy} />
        </div>
      ))}
      {legacy && <ReadAloudDownload read={read} />}
    </div>
  );
}

function Voice({ engine, legacy }: { engine: VoiceEngine; legacy?: boolean }) {
  const chat = useAgentChat({ adapter: mockAdapter([]), storageKey: false });
  voice = useVoiceMode({ chat, engine });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      <VoiceControl voice={voice} downloadCard={!legacy} />
      {legacy && <VoiceModeDownload voice={voice} />}
    </div>
  );
}

/** Development warnings on; what they said, without `useAgentChat({ adapter })`'s own (these tests use a mock adapter). */
const warnings = () => {
  (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
  const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
  return { said: () => spy.mock.calls.map((c) => String(c[0])).filter((s) => !s.includes("#chat-adapter")) };
};

afterEach(() => {
  delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
  resetDeprecations();
  vi.restoreAllMocks();
});

describe("the controls show their own download card", () => {
  it("MicButton: the press offers the model by name, the card's Download fetches it, then it listens", async () => {
    const warn = warnings();
    const transcriber = mockTranscriber(["two mugs"], { ...needsDownload, label: "Whisper base" });
    await render(<Dictation transcriber={transcriber} />);
    await userEvent.click(part("micButton")!);
    await until(() => !!part("downloadCard"), 2000, "the card");
    expect(part("downloadCard")!.textContent).toMatch(/Whisper base/);
    expect(transcriber.prepares).toBe(0);
    await userEvent.click(startButton()!);
    await until(() => transcriber.prepares === 1 && !part("downloadCard"), 3000, "the download done");
    expect(dictation.status?.state).toBe("ready");
    expect(warn.said()).toEqual([]);
  });

  it("ReadAloud: the card shows under the message whose press offered it, and the download completes", async () => {
    const speaker = mockSpeaker({ ...needsDownload, label: "Supertonic" });
    const screen = await render(<Reading speaker={speaker} />);
    const second = screen.getByTestId("a2").element() as HTMLElement;
    const first = screen.getByTestId("a1").element() as HTMLElement;
    await userEvent.click(second.querySelector<HTMLButtonElement>('[data-wa-part="readAloudButton"]')!);
    await until(() => !!second.querySelector('[data-wa-part="downloadCard"]'), 2000, "the card under a2");
    expect(first.querySelector('[data-wa-part="downloadCard"]')).toBeNull();
    expect(read.offeredFor).toBe("a2");
    await userEvent.click(startButton()!);
    await until(() => speaker.prepares === 1 && !part("downloadCard"), 3000, "the download done");
    expect(read.offeredFor).toBeNull();
    read.stop();
  });

  it("VoiceControl: the press offers the engine's download, the card's Download fetches it", async () => {
    const engine = mockVoice([], needsDownload);
    await render(<Voice engine={engine} />);
    await userEvent.click(part("voiceButton")!);
    await until(() => !!part("downloadCard"), 2000, "the card");
    await userEvent.click(startButton()!);
    await until(() => engine.prepares === 1 && !part("downloadCard"), 3000, "the download done");
    if (voice.state !== "idle") voice.toggle();
  });
});

describe("the props helpers take one options object", () => {
  it("micButtonProps(dictation, { t }) reads the language and the name from the controls; the old form warns once", async () => {
    const warn = warnings();
    await render(<Dictation transcriber={mockTranscriber([], { label: "Whisper base", languages: ["en"] })} />);
    await until(() => dictation.available, 2000, "dictation");
    const now = micButtonProps(dictation, { t });
    const old = micButtonProps(dictation, t, "en", "en", "Whisper base");
    micButtonProps(dictation, t, "en", "en", "Whisper base");
    expect(now).toMatchObject({ label: old.label, state: old.state, unavailable: old.unavailable, hint: old.hint });
    expect(dictation.name).toBe("Whisper base");
    expect(dictation.language).toBe("en");
    expect(warn.said()).toEqual([
      expect.stringMatching(/micButtonProps\(dictation, t, locale, language, name\) is deprecated.*#voice-props-helpers$/),
    ]);
  });

  it("readAloudProps(read, { message, t }) and voiceControlProps(voice, { t }); the old forms warn once each", async () => {
    const warn = warnings();
    await render(<Reading speaker={mockSpeaker()} />);
    await until(() => read.available, 2000, "read-aloud");
    const message = messages[0]!;
    expect(readAloudProps(read, { message, t })).toMatchObject({ label: readAloudProps(read, message, t, "en", "en").label });
    readAloudProps(read, message, t, "en", "en");
    await render(<Voice engine={mockVoice()} />);
    await until(() => voice.available, 2000, "voice mode");
    expect(voiceControlProps(voice, { t }).label).toBe(voiceControlProps(voice, t).label);
    voiceControlProps(voice, t);
    const said = warn.said();
    expect(said).toHaveLength(2);
    expect(said[0]).toMatch(/^\[webmcp-agents\] readAloudProps\(read, message, t, locale, language\) is deprecated.*#voice-props-helpers$/);
    expect(said[1]).toMatch(/^\[webmcp-agents\] voiceControlProps\(voice, t\) is deprecated.*#voice-props-helpers$/);
  });
});

describe("the *Download components", () => {
  it("still show the card where the app placed them, and warn once each", async () => {
    const warn = warnings();
    const transcriber = mockTranscriber([], needsDownload);
    await render(<Dictation transcriber={transcriber} legacy />);
    await userEvent.click(part("micButton")!);
    await until(() => !!part("downloadCard"), 2000, "the dictation card");
    await render(<Reading speaker={mockSpeaker(needsDownload)} legacy />);
    await render(<Voice engine={mockVoice([], needsDownload)} legacy />);
    const said = warn.said();
    expect(said).toEqual([
      "[webmcp-agents] DictationDownload is deprecated: MicButton shows its own download card. See /docs/more/migration#voice-download-cards",
      "[webmcp-agents] ReadAloudDownload is deprecated: ReadAloud shows its own download card. See /docs/more/migration#voice-download-cards",
      "[webmcp-agents] VoiceModeDownload is deprecated: VoiceControl shows its own download card. See /docs/more/migration#voice-download-cards",
    ]);
  });
});
