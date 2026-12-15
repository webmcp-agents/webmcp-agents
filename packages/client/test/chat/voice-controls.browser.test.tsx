/**
 * The voice controls outside `<AgentChat>` (task 2.7, R-CUSTOM-2): `MicButton`, `ReadAloud` and `VoiceControl` show
 * their own download card (naming the model from the controls) and finish the download through it; the props helpers
 * take one options object. None of it warns.
 */
import { until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockSpeaker, mockTranscriber, mockVoice } from "../../src/testing";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { MicButton, micButtonProps } from "../../src/chat/components/MicButton";
import { ReadAloud, readAloudProps } from "../../src/chat/components/ReadAloud";
import { VoiceControl, voiceControlProps } from "../../src/chat/components/VoiceControl";
import { createTranslator } from "../../src/chat/customize/translate";
import { useAgentChat } from "../../src/chat/session/use-agent-chat";
import type { AgentMessage } from "@webmcp-agents/core/internal";
import type { Speaker, Transcriber, VoiceEngine } from "../../src/chat/voice-types";
import { type ReadAloudControls, useReadAloud } from "../../src/chat/voice/read-aloud";
import { type DictationControls, useDictation } from "../../src/chat/voice/use-dictation";
import { useVoiceMode, type VoiceModeControls } from "../../src/chat/voice/voice-mode/use-voice-mode";

const needsDownload = { status: { state: "needs-download" as const, bytes: 77_000_000 }, download: [0.5] };
const t = createTranslator();
const part = (name: string) => document.querySelector<HTMLElement>(`[data-wa-part="${name}"]`);
const startButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-wa-part="downloadButton"]')].find((b) => b.textContent === "Download");

let dictation: DictationControls;
let read: ReadAloudControls;
let voice: VoiceModeControls;

function Dictation({ transcriber }: { transcriber: Transcriber }) {
  const chat = useAgentChat({ llm: mockAdapter([]), storageKey: false });
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  dictation = useDictation({ chat, transcriber, value, setValue, inputRef });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      <textarea ref={inputRef} aria-label="Message" value={value} onChange={(e) => setValue(e.target.value)} />
      <MicButton dictation={dictation} />
    </div>
  );
}

const messages: AgentMessage[] = [
  { id: "a1", role: "assistant", parts: [{ type: "text", text: "Your order is placed." }] },
  { id: "a2", role: "assistant", parts: [{ type: "text", text: "Anything else?" }] },
];

function Reading({ speaker }: { speaker: Speaker }) {
  const chat = useAgentChat({ llm: mockAdapter([]), storageKey: false });
  read = useReadAloud({ chat, speaker });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      {messages.map((m) => (
        <div key={m.id} data-testid={m.id}>
          <ReadAloud read={read} message={m} />
        </div>
      ))}
    </div>
  );
}

function Voice({ engine }: { engine: VoiceEngine }) {
  const chat = useAgentChat({ llm: mockAdapter([]), storageKey: false });
  voice = useVoiceMode({ chat, engine });
  return (
    <div className="wa-chat" data-web-agents-ui="test-chat">
      <VoiceControl voice={voice} />
    </div>
  );
}

/** What the console warned. */
const warnings = () => {
  const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
  return { said: () => spy.mock.calls.map((c) => String(c[0])) };
};

afterEach(() => {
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
  it("micButtonProps(dictation, { t }) reads the language and the name from the controls", async () => {
    const warn = warnings();
    await render(<Dictation transcriber={mockTranscriber([], { label: "Whisper base", languages: ["en"] })} />);
    await until(() => dictation.available, 2000, "dictation");
    const now = micButtonProps(dictation, { t });
    expect(now).toMatchObject({ label: micButtonProps(dictation, { t, locale: "en", language: "en", name: "Whisper base" }).label });
    expect(dictation.name).toBe("Whisper base");
    expect(dictation.language).toBe("en");
    expect(warn.said()).toEqual([]);
  });

  it("readAloudProps(read, { message, t }) and voiceControlProps(voice, { t })", async () => {
    const warn = warnings();
    await render(<Reading speaker={mockSpeaker()} />);
    await until(() => read.available, 2000, "read-aloud");
    const message = messages[0]!;
    expect(readAloudProps(read, { message, t })).toMatchObject({
      label: readAloudProps(read, { message, t, locale: "en", language: "en" }).label,
    });
    await render(<Voice engine={mockVoice()} />);
    await until(() => voice.available, 2000, "voice mode");
    expect(voiceControlProps(voice, { t }).label).toBeTruthy();
    expect(warn.said()).toEqual([]);
  });
});
