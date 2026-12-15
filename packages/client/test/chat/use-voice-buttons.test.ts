/**
 * The voice and quote hooks (design D7, task group 5), in Node: each hook is rendered once through
 * `react-dom/server` and what it returned is read. One stable name with `aria-pressed` for the toggles (UX review V1),
 * the press passed through when unavailable so it can say why (V3), the press ignored while dictation finishes, the
 * wave bars' shares, and the quote labels.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type MicButtonState, useMicButton } from "../../src/chat/hooks/use-mic-button";
import { quoteExcerpt, useQuoteChip, useQuotes } from "../../src/chat/hooks/use-quote-chip";
import { type ReadAloudButtonState, useReadAloudButton } from "../../src/chat/hooks/use-read-aloud";
import { type VoiceControlState, useVoiceControl, waveBars } from "../../src/chat/hooks/use-voice-control";
import type { AgentMessage } from "@webmcp-agents/core/internal";
import type { DictationControls, DictationState } from "../../src/chat/voice/use-dictation";
import type { ReadAloudControls, ReadAloudState } from "../../src/chat/voice/read-aloud";
import type { VoiceModeControls, VoiceModeState } from "../../src/chat/voice/voice-mode/use-voice-mode";

let use: () => unknown = () => null;
let captured: unknown;

/** Calls the hook under test and keeps what it returned. */
function Probe() {
  captured = use();
  return null;
}

/** Renders `hook()` once (server render: no DOM, no effects) and returns what it returned. */
function render<T>(hook: () => T): T {
  use = hook;
  renderToString(createElement(Probe));
  return captured as T;
}

/** Dictation controls in a state, with a spy as the press. */
function dictation(state: DictationState, extra: Partial<DictationControls> = {}): DictationControls {
  return {
    available: true,
    state,
    level: () => 0,
    toggle: vi.fn(),
    stop: vi.fn(),
    discard: vi.fn(),
    error: null,
    status: undefined,
    languageSupported: true,
    download: { card: null, bytes: undefined, start: vi.fn(), cancel: vi.fn() },
    announcement: null,
    ...extra,
  } as unknown as DictationControls;
}

const mic = (d: DictationControls): MicButtonState => render(() => useMicButton({ dictation: d, language: "en" }));

describe("useMicButton", () => {
  it("keeps one name in every state and says the state with aria-pressed and aria-busy (V1)", () => {
    const idle = mic(dictation("idle"));
    const listening = mic(dictation("listening"));
    const stopping = mic(dictation("stopping"));
    expect([idle.name, listening.name, stopping.name]).toEqual(["Dictate", "Dictate", "Dictate"]);
    expect([idle.pressed, listening.pressed, stopping.pressed]).toEqual([false, true, true]);
    expect([idle.busy, listening.busy, stopping.busy]).toEqual([false, false, true]);
    // the state's own words are the tooltip, and what a replacement gets as `label`
    expect(listening.props.label).toBe("Stop dictating");
  });

  it("the tooltip says why a disabled button is off, without a press", () => {
    // ready: the state's own words
    expect(mic(dictation("idle")).props.hint).toBe("Dictate");
    // a catalog code is worded by the chat; a bare reason is shown as the piece gave it
    const noKey = dictation("idle", { status: { state: "unavailable", reason: "no key", code: "voice_not_configured" } });
    expect(mic(noKey).props.hint).toBe("Voice isn't set up on this site.");
    expect(mic(dictation("idle", { status: { state: "unavailable", reason: "no WebGPU" } })).props.hint).toBe("no WebGPU");
    // a language the transcriber lacks
    expect(mic(dictation("idle", { languageSupported: false })).props.hint).toMatch(/English/);
  });

  it("passes the press through when unavailable (so it can say why), and ignores it while finishing", () => {
    const off = dictation("idle", { status: { state: "unavailable", reason: "no WebGPU" } });
    const unavailable = mic(off);
    expect(unavailable.disabled).toBe(true);
    unavailable.press();
    expect(off.toggle).toHaveBeenCalledOnce();

    const finishing = dictation("stopping");
    mic(finishing).press();
    expect(finishing.toggle).not.toHaveBeenCalled();
  });
});

/** Read-aloud controls with one message in a state. */
function reading(state: ReadAloudState): ReadAloudControls {
  return {
    stateOf: () => state,
    toggle: vi.fn(),
    error: null,
    status: undefined,
    languageSupported: true,
  } as unknown as ReadAloudControls;
}

const reply = { id: "m1", role: "assistant", parts: [{ type: "text", text: "Hi." }] } as unknown as AgentMessage;
const read = (r: ReadAloudControls): ReadAloudButtonState => render(() => useReadAloudButton({ read: r, message: reply, language: "en" }));

describe("useReadAloudButton", () => {
  it("is named Read aloud while it plays, pressed, with the stop icon; the tooltip says the voice is generated", () => {
    const playing = read(reading("playing"));
    expect(playing.name).toBe("Read aloud");
    expect(playing.pressed).toBe(true);
    expect(playing.icon).toBe("stop");
    expect(playing.props.hint).toMatch(/Generated voice/);
    expect(read(reading("preparing")).busy).toBe(true);
    expect(read(reading("idle")).pressed).toBe(false);
  });
});

/** Voice-mode controls in a state. */
function voiceMode(state: VoiceModeState, muted = false): VoiceModeControls {
  return {
    available: true,
    state,
    muted,
    level: () => 0,
    toggle: vi.fn(),
    mute: vi.fn(),
    end: vi.fn(),
    lastEnd: null,
    error: null,
    status: undefined,
    announcement: null,
  } as unknown as VoiceModeControls;
}

const control = (v: VoiceModeControls): VoiceControlState => render(() => useVoiceControl({ voice: v }));

describe("useVoiceControl", () => {
  it("the tooltip says why voice mode is off, without a press", () => {
    expect(control(voiceMode("idle")).props.hint).toBe("Start voice mode");
    const off = { ...voiceMode("idle"), status: { state: "unavailable", reason: "no key", code: "voice_not_configured" } };
    expect(control(off as VoiceModeControls).props.hint).toBe("Voice isn't set up on this site.");
  });

  it("names mute once, says muted with aria-pressed, and keeps Start and End apart (V1, V2)", () => {
    const idle = control(voiceMode("idle"));
    expect(idle.active).toBe(false);
    expect(idle.props.label).toBe("Start voice mode");
    const muted = control(voiceMode("listening", true));
    expect(muted.active).toBe(true);
    expect(muted.muteName).toBe("Mute microphone");
    expect(muted.props.muteLabel).toBe("Unmute microphone");
    expect(muted.props.label).toBe("End voice mode");
    // muted: the wave follows no level
    expect(muted.measured).toBe(false);
    expect(control(voiceMode("listening")).measured).toBe(true);
  });

  it("gives the five wave bars their shares, the middle one tallest, slower while thinking", () => {
    const bars = waveBars("listening");
    const shares = bars.map((b) => Math.round(Number((b.style as Record<string, unknown>)["--wa-chat-wave-share"]) * 100) / 100);
    expect(shares).toEqual([0.4, 0.85, 1, 0.85, 0.4]);
    const swing = (state: VoiceModeState) => String((waveBars(state)[0]!.style as Record<string, unknown>)["--wa-chat-wave-animation"]);
    expect(swing("listening")).not.toContain("1.5");
    expect(swing("thinking")).toContain("1.5");
  });
});

describe("useQuoteChip and useQuotes", () => {
  it("names the remove button for the quote and marks a shortened one", () => {
    const remove = vi.fn();
    const chip = render(() => useQuoteChip({ quote: { text: "Stoneware,\n350 ml", shortened: true }, remove }));
    expect(chip.removeLabel).toBe("Remove quote: Stoneware, 350 ml");
    expect(chip.shortenedLabel).toBe("Shortened");
    expect(quoteExcerpt("x".repeat(60))).toBe(`${"x".repeat(40)}…`);
  });

  it("a list with remove is the composer's; without, a sent message's", () => {
    const pending = render(() =>
      useQuotes({ quotes: [{ id: "q1", text: "a" }], remove: vi.fn(), notice: null, announcement: "Quote added." }),
    );
    expect(pending).toMatchObject({ sent: false, label: "Quoted passages", announcement: "Quote added." });
    const sent = render(() => useQuotes({ quotes: [{ text: "a" }] }));
    expect(sent).toMatchObject({ sent: true, notice: null, announcement: "" });
  });
});
