/**
 * The voice blocks (D39): the speech input and the conversation bar show and press the chat's own dictation and voice
 * mode (driven by the kit's `mockTranscriber` / `mockVoice`), one microphone at a time in the chat block, no
 * microphone or audio code in any block, and the ported visuals' pure parts (bars, keys, device lists). The registry
 * has no browser project: markup is server-rendered, interaction is the exported functions the blocks call.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTranslator, type DictationControls, type VoiceModeControls, type VoicePrepare } from "@webmcp-agents/client/chat";
import { mockTranscriber, mockVoice } from "@webmcp-agents/client/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { audioInputs } from "../default/agent-mic-selector/agent-mic-selector";
import {
  AgentBarVisualizer,
  barHeight,
  barSequence,
  levelDriven,
  speakingWave,
} from "../default/agent-bar-visualizer/agent-bar-visualizer";
import { AgentConversationBar, dictationAllowed, exclusiveVoiceToggle } from "../default/agent-conversation-bar/agent-conversation-bar";
import { processingBars, staticBars } from "../default/agent-live-waveform/agent-live-waveform";
import { AgentSpeechInput, AgentVoiceDownload, pressMic } from "../default/agent-speech-input/agent-speech-input";
import { AgentVoiceButton, voiceButtonPressable, voiceButtonState } from "../default/agent-voice-button/agent-voice-button";
import { scrubKey, seededLevels } from "../default/agent-waveform/agent-waveform";

const here = dirname(fileURLToPath(import.meta.url));
const VOICE_BLOCKS = [
  "agent-live-waveform",
  "agent-waveform",
  "agent-bar-visualizer",
  "agent-voice-button",
  "agent-mic-selector",
  "agent-speech-input",
  "agent-conversation-bar",
];
const source = (block: string): string => readFileSync(join(here, "..", "default", block, `${block}.tsx`), "utf8");
const t = createTranslator();

const noPrepare: VoicePrepare = {
  status: { state: "ready" },
  card: null,
  bytes: undefined,
  ensure: () => "ready",
  whenReady: () => Promise.resolve(),
  start: () => {},
  cancel: () => {},
};

/** A dictation's controls over a transcriber, as `useDictation` returns them; `calls` records the presses. */
function dictation(over: Partial<DictationControls> = {}, transcriber = mockTranscriber()) {
  const calls: string[] = [];
  const controls: DictationControls = {
    available: true,
    state: "idle",
    level: () => 0.5,
    toggle: () => void calls.push("dictation.toggle"),
    stop: () => void calls.push("dictation.stop"),
    discard: () => void calls.push("dictation.discard"),
    error: null,
    status: transcriber.status?.(),
    languageSupported: true,
    download: noPrepare,
    announcement: null,
    transcriber,
    language: "en",
    name: undefined,
    models: [],
    meterRef: { current: null },
    ...over,
  };
  return { controls, calls };
}

/** Voice mode's controls over an engine, as `useVoiceMode` returns them. */
function voiceMode(over: Partial<VoiceModeControls> = {}, engine = mockVoice()) {
  const calls: string[] = [];
  const controls: VoiceModeControls = {
    available: true,
    state: "idle",
    muted: false,
    level: () => 0.5,
    toggle: () => void calls.push("voice.toggle"),
    mute: (m) => void calls.push(`voice.mute:${m}`),
    end: () => void calls.push("voice.end"),
    lastEnd: null,
    error: null,
    status: engine.status?.(),
    download: noPrepare,
    downloads: engine.downloads?.() ?? [],
    announcement: null,
    engine,
    language: "en",
    name: undefined,
    models: [],
    meterRef: { current: null },
    ...over,
  };
  return { controls, calls };
}

describe("no microphone or audio code of their own", () => {
  it.each(VOICE_BLOCKS)("%s never opens a microphone, an audio context or a recognizer", (block) => {
    // the code only: the port notes name what upstream used (`getUserMedia`, `framer-motion`) to say it is gone
    const code = source(block)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/getUserMedia|new AudioContext|AnalyserNode|SpeechRecognition|framer-motion|from "three"/);
  });

  it.each(VOICE_BLOCKS)("%s keeps ElevenLabs UI's MIT notice and names the upstream commit", (block) => {
    const code = source(block);
    expect(code).toContain("Copyright (c) 2025 Eleven Labs Inc.");
    expect(code).toContain("Permission is hereby granted, free of charge");
    expect(code).toContain("e104e48c52abe19479b613ee1e6009daa8384847");
  });

  it("the speech input and the conversation bar run on the chat's hooks, and the chat block wires both", () => {
    const chat = readFileSync(join(here, "..", "default", "agent-chat", "agent-chat.tsx"), "utf8");
    // the chat's server offers them when the app passes no engine (voice from the manifest)
    expect(chat).toMatch(/useDictation\(\{ chat, transcriber,/);
    expect(chat).toMatch(/useVoiceMode\(\{ chat, engine: voice,/);
    expect(chat).toContain("exclusiveVoiceToggle(voiceMode, dictation)");
    expect(chat).toMatch(/canDictate = dictation\.available && dictationAllowed\(voiceMode\)/);
  });
});

describe("agent-speech-input", () => {
  it("offers nothing without a transcriber that can open the microphone", () => {
    const { controls } = dictation({ available: false });
    expect(renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t }))).toBe("");
  });

  it("idle: one Dictate button, not pressed", () => {
    const { controls } = dictation({}, mockTranscriber(["hello"]));
    const html = renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t }));
    expect(html).toContain('data-wa-part="micButton"');
    expect(html).toContain('aria-label="Dictate"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("Discard dictation");
  });

  it("listening: Stop, pressed, the state in words, a discard button and the level", () => {
    const { controls } = dictation({ state: "listening", announcement: { kind: "started", id: 1 } });
    const html = renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t }));
    expect(html).toContain('aria-label="Stop dictating"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-wa-part="micLevel"');
    expect(html).toContain("Listening…");
    expect(html).toContain('aria-label="Discard dictation"');
    expect(html).toMatch(/role="status"[^>]*>Listening…/);
  });

  it("a transcriber unavailable here disables the button and says why (mockTranscriber's status)", () => {
    const transcriber = mockTranscriber([], { status: { state: "unavailable", reason: "no", code: "voice_not_configured" } });
    const { controls } = dictation({ error: "voice_not_configured" }, transcriber);
    const html = renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t }));
    expect(html).toContain('aria-disabled="true"');
    expect(html).toMatch(/role="alert"[^>]*>Voice isn&#x27;t set up on this site\./);
  });

  it("a press on an unavailable transcriber still reaches toggle, so the hook can say why (R-STT-8)", () => {
    const transcriber = mockTranscriber([], { status: { state: "unavailable", reason: "no", code: "voice_not_configured" } });
    const { controls, calls } = dictation({}, transcriber);
    const html = renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t }));
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<button[^>]* disabled=""/);
    pressMic(controls.state, controls.toggle);
    expect(calls).toEqual(["dictation.toggle"]);
  });

  it("a press while preparing cancels (reaches toggle); only stopping ignores it", () => {
    const { controls, calls } = dictation({ state: "preparing" });
    pressMic("preparing", controls.toggle);
    pressMic("stopping", controls.toggle);
    expect(calls).toEqual(["dictation.toggle"]);
  });

  it("a language the transcriber lacks names the model and the language", () => {
    const { controls } = dictation({ languageSupported: false, error: "voice_language_unsupported" });
    const html = renderToStaticMarkup(createElement(AgentSpeechInput, { dictation: controls, t, language: "ar", name: "Moonshine" }));
    expect(html).toContain("Moonshine doesn&#x27;t support Arabic.");
  });

  it("the download is offered, never started, until the person clicks (the card's Download)", () => {
    const transcriber = mockTranscriber([], { status: { state: "needs-download", bytes: 77_000_000 } });
    const html = renderToStaticMarkup(
      createElement(AgentVoiceDownload, {
        prepare: { ...noPrepare, status: transcriber.status?.(), card: { state: "needs-download", bytes: 77_000_000 }, bytes: 77_000_000 },
        title: t("voice.download.offer", { model: "Whisper" }),
        privacy: t("voice.download.privacy"),
        t,
      }),
    );
    expect(html).toContain("Download Whisper to dictate");
    expect(html).toContain(">Download<");
    expect(transcriber.prepares).toBe(0);
  });

  it("once the files are in, the card says the model is starting, not downloading", () => {
    const render = (card: NonNullable<typeof noPrepare.card>) =>
      renderToStaticMarkup(
        createElement(AgentVoiceDownload, { prepare: { ...noPrepare, card, bytes: 77_000_000 }, title: "", privacy: "", t }),
      );
    const downloaded = render({ state: "downloading", progress: 1 });
    expect(downloaded).toContain(t("download.starting"));
    expect(downloaded).toContain(t("download.firstStart"));
    expect(downloaded).not.toContain(t("download.title"));
    const fromDisk = render({ state: "loading", progress: 1 });
    expect(fromDisk).toContain(t("download.starting"));
    expect(fromDisk).toContain(t("download.alreadyHere"));
    const halfway = render({ state: "downloading", progress: 0.5 });
    expect(halfway).toContain(t("download.title"));
    expect(halfway).not.toContain(t("download.starting"));
  });
});

describe("agent-conversation-bar", () => {
  it("idle: Start voice mode, no mute, no state", () => {
    const { controls } = voiceMode({}, mockVoice([{ say: "hi" }, { reply: "hello" }]));
    const html = renderToStaticMarkup(createElement(AgentConversationBar, { voice: controls, t }));
    expect(html).toContain('aria-label="Start voice mode"');
    expect(html).not.toContain('data-wa-part="voiceMute"');
    expect(html).not.toContain('data-wa-part="voiceState"');
  });

  it("listening: End voice mode, the state in words, mute", () => {
    const { controls } = voiceMode({ state: "listening", announcement: { kind: "listening", id: 1 } });
    const html = renderToStaticMarkup(createElement(AgentConversationBar, { voice: controls, t }));
    expect(html).toContain('aria-label="End voice mode"');
    expect(html).toMatch(/data-wa-part="voiceState"[^>]*>Listening</);
    expect(html).toContain('aria-label="Mute microphone"');
  });

  it("muted: the state says so and the mute button offers to unmute", () => {
    const { controls } = voiceMode({ state: "listening", muted: true });
    const html = renderToStaticMarkup(createElement(AgentConversationBar, { voice: controls, t }));
    expect(html).toContain(">Muted<");
    expect(html).toContain('aria-label="Unmute microphone"');
  });

  it("says why the last session ended, with the button to start again", () => {
    const { controls } = voiceMode({ lastEnd: { reason: "idle" } });
    const html = renderToStaticMarkup(createElement(AgentConversationBar, { voice: controls, t }));
    expect(html).toContain("Voice mode ended after a minute of silence.");
    expect(html).toContain('aria-label="Start voice mode"');
  });

  it("one offer names every model the engine downloads (mockVoice's models)", () => {
    const engine = mockVoice([], {
      status: { state: "needs-download", bytes: 120_000_000 },
      models: [{ id: "whisper-base", label: "Whisper base", brief: "Speech to text", bytes: 77_000_000, cached: false, selected: true }],
    });
    const { controls } = voiceMode(
      {
        downloads: engine.models?.() ?? [],
        download: { ...noPrepare, card: { state: "needs-download", bytes: 120_000_000 }, bytes: 120_000_000 },
      },
      engine,
    );
    const html = renderToStaticMarkup(createElement(AgentConversationBar, { voice: controls, t }));
    expect(html).toContain("Voice mode needs to download Whisper base");
    expect(engine.prepares).toBe(0);
  });
});

describe("one microphone at a time (the chat block)", () => {
  it("starting voice mode stops a running dictation first, in the same press", () => {
    const d = dictation({ state: "listening" });
    const v = voiceMode();
    const others: string[] = [];
    exclusiveVoiceToggle(v.controls, d.controls, () => others.push("readAloud.stop"))();
    expect([...d.calls, ...others, ...v.calls]).toEqual(["dictation.stop", "readAloud.stop", "voice.toggle"]);
  });

  it("ending voice mode leaves dictation alone", () => {
    const d = dictation();
    const v = voiceMode({ state: "speaking" });
    exclusiveVoiceToggle(v.controls, d.controls)();
    expect(d.calls).toEqual([]);
    expect(v.calls).toEqual(["voice.toggle"]);
  });

  it("no dictation control while voice mode runs", () => {
    expect(dictationAllowed(undefined)).toBe(true);
    expect(dictationAllowed({ state: "idle" })).toBe(true);
    for (const state of ["connecting", "listening", "thinking", "speaking"] as const) expect(dictationAllowed({ state })).toBe(false);
  });
});

describe("the ported visuals", () => {
  it("voice button: dictation states map to preparing, recording and processing", () => {
    expect(voiceButtonState({ state: "listening", error: null })).toBe("recording");
    expect(voiceButtonState({ state: "preparing", error: null })).toBe("preparing");
    expect(voiceButtonState({ state: "stopping", error: null })).toBe("processing");
    expect(voiceButtonState({ state: "idle", error: "microphone_blocked" })).toBe("error");
    expect(voiceButtonState({ state: "idle", error: null })).toBe("idle");
  });

  it("voice button: pressable while preparing, aria-disabled (never native disabled) while processing", () => {
    expect(voiceButtonPressable("preparing")).toBe(true);
    expect(voiceButtonPressable("error")).toBe(true);
    expect(voiceButtonPressable("processing")).toBe(false);
    const preparing = renderToStaticMarkup(createElement(AgentVoiceButton, { state: "preparing", label: "Dictate" }));
    expect(preparing).toContain('aria-busy="true"');
    expect(preparing).not.toContain("aria-disabled");
    expect(preparing).not.toMatch(/<button[^>]* disabled=""/);
    const processing = renderToStaticMarkup(createElement(AgentVoiceButton, { state: "processing", label: "Dictate" }));
    expect(processing).toContain('aria-disabled="true"');
    expect(processing).not.toMatch(/<button[^>]* disabled=""/);
  });

  it("live waveform: bars stay within 0–1, silence draws nothing tall", () => {
    for (const bar of staticBars(1, 20, 3.2)) expect(bar).toBeGreaterThanOrEqual(0), expect(bar).toBeLessThanOrEqual(1);
    expect(Math.max(...staticBars(0, 20, 1))).toBe(0);
    for (const bar of processingBars(20, 2)) expect(bar).toBeGreaterThanOrEqual(0.05), expect(bar).toBeLessThanOrEqual(1);
  });

  it("bar visualizer: a sweep while connecting, the middle while listening, all while speaking", () => {
    expect(barSequence("connecting", 5)).toEqual([
      [0, 4],
      [1, 3],
      [2, 2],
      [3, 1],
      [4, 0],
    ]);
    expect(barSequence("listening", 5)).toEqual([[2], [-1]]);
    expect(barSequence("speaking", 3)).toEqual([[0, 1, 2]]);
    expect(barSequence("idle", 3)).toEqual([[]]);
    expect(barHeight(0, 0, 15, 20, 100, 0)).toBe(20);
    expect(barHeight(1, 7, 15, 20, 100, 0)).toBeLessThanOrEqual(100);
  });

  it("bar visualizer: only listening follows the level; speaking is a level-free wave", () => {
    expect(levelDriven("listening")).toBe(true);
    for (const state of ["speaking", "thinking", "connecting", "idle", "initializing"] as const) expect(levelDriven(state)).toBe(false);
    const waves = Array.from({ length: 15 }, (_, i) => speakingWave(i, 15, 20, 100));
    for (const wave of waves) {
      expect(wave.from).toBe(20);
      expect(wave.to).toBeGreaterThan(20);
      expect(wave.to).toBeLessThanOrEqual(100);
      expect(wave.duration).toBeGreaterThan(0);
    }
    expect(waves[7]?.to).toBe(100);
    expect(new Set(waves.map((w) => w.delay)).size).toBeGreaterThan(1);
    const html = renderToStaticMarkup(createElement(AgentBarVisualizer, { state: "speaking", level: () => 0 }));
    expect(html).toContain('data-state="speaking"');
    // the frame loop that polls the level runs only where levelDriven says so
    expect(source("agent-bar-visualizer")).toMatch(/const moving = levelDriven\(state\)/);
  });

  it("scrubber keys: arrows follow the reading direction, Home and End jump, values stay in range", () => {
    expect(scrubKey("ArrowRight", 10, 100, 5, false)).toBe(15);
    expect(scrubKey("ArrowRight", 10, 100, 5, true)).toBe(5);
    expect(scrubKey("ArrowLeft", 2, 100, 5, false)).toBe(0);
    expect(scrubKey("End", 2, 100, 5, false)).toBe(100);
    expect(scrubKey("Home", 50, 100, 5, false)).toBe(0);
    expect(scrubKey("PageUp", 95, 100, 5, false)).toBe(100);
    expect(scrubKey("a", 10, 100, 5, false)).toBeUndefined();
    expect(seededLevels(4, 1)).toEqual(seededLevels(4, 1));
  });

  it("mic selector: audio inputs only, without the system's default aliases, names cleaned", () => {
    const list = [
      { kind: "audioinput", deviceId: "default", label: "Default - Built-in", groupId: "g" },
      { kind: "audioinput", deviceId: "abc", label: "USB Mic (046d:0825)", groupId: "g1" },
      { kind: "videoinput", deviceId: "cam", label: "Camera", groupId: "g2" },
      { kind: "audioinput", deviceId: "def", label: "", groupId: "g3" },
    ] as const;
    expect(audioInputs(list as unknown as MediaDeviceInfo[])).toEqual([
      { deviceId: "abc", label: "USB Mic", groupId: "g1" },
      { deviceId: "def", label: "", groupId: "g3" },
    ]);
  });
});
