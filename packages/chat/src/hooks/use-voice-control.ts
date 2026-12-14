/**
 * The voice-mode control's logic (design D7): the props it gets from the voice-mode controls (`voiceControlProps`,
 * public through `components/VoiceControl`), the one level meter (the idle button's ring or the orb's wave), the wave
 * bars' styles, and the focus hand-over between Start and End (UX review V8). `VoiceControl` renders what this
 * returns; `components.VoiceControl` gets its `props`.
 */
import { type CSSProperties, type FocusEvent, type RefObject, useCallback, useEffect, useId, useRef } from "react";
import { useChatContext } from "../customize/context";
import { warnDeprecated } from "../dev";
import type { MessageKey, Translate } from "../customize/types";
import { unavailableReason } from "../lib/unavailable-reason";
import { useLevelMeter } from "../voice/level";
import type { VoiceModeAnnouncement, VoiceModeControls, VoiceModeState } from "../voice/voice-mode/use-voice-mode";

/** What the voice control shows and does: the built-in one's props, and a replacement's (with `PartProps`). */
export interface VoiceControlProps {
  /** Where voice mode is: `idle`, or the session's `connecting` / `listening` / `thinking` / `speaking`. */
  state: VoiceModeState;
  /** The microphone is muted (the session stays open). */
  muted: boolean;
  /** The press: start when idle (call it from the click itself: the microphone is asked for in it), end otherwise. */
  toggle(): void;
  /** Mute or unmute. */
  toggleMute(): void;
  /** The input level now, 0–1. Poll it once per frame while `state` is `listening` (skip under reduced motion). */
  level(): number;
  /**
   * The agent's voice level now, 0–1, while `state` is `speaking`; `undefined` when the engine does not report one
   * (then show a steady wave).
   */
  outputLevel(): number | undefined;
  /** End the session (the End button). */
  end(): void;
  /** End's visible text ("End"); its accessible name is `label`. */
  endLabel: string;
  /** The button's accessible name for its state ("Start voice mode", "End voice mode"), in the page's language. */
  label: string;
  /** The state in words ("Listening", "Muted"…), shown next to the button while a session runs; "" when idle. */
  stateLabel: string;
  /** The mute button's accessible name ("Mute microphone" / "Unmute microphone"). */
  muteLabel: string;
  /** The engine cannot run here (a language it lacks, a missing package, an endpoint not set up): `aria-disabled`. */
  unavailable: boolean;
  /**
   * The button's tooltip: `label`, or why voice mode cannot run here when `unavailable` ("Voice isn't set up on this
   * site."), so a disabled button explains itself on hover and focus.
   */
  hint: string;
  /** Why the last session ended or a press failed, with the button to start again; null when there is nothing to say. */
  message: string | null;
  /** The live region's text: each state change, mute, the end, once each. */
  announcement: string;
}

/** The catalog key of each state's words. */
const STATES: Record<Exclude<VoiceModeState, "idle">, MessageKey> = {
  connecting: "voice.mode.state.connecting",
  listening: "voice.mode.state.listening",
  thinking: "voice.mode.state.thinking",
  speaking: "voice.mode.state.speaking",
};

/** What the last session's end says: nothing for the person's own end, else why, in the page's language. */
function endMessage(voice: VoiceModeControls, t: Translate): string | null {
  if (voice.error) return t(`errors.${voice.error}` as MessageKey);
  const end = voice.lastEnd;
  if (!end || end.reason === "user" || end.reason === "closed") return null;
  if (end.reason === "error") return t("voice.mode.ended.error", { reason: t(`errors.${end.code ?? "voice_failed"}` as MessageKey) });
  return t(`voice.mode.ended.${end.reason}` as MessageKey);
}

/** The live region's words for one announcement. */
function announcementText(kind: VoiceModeAnnouncement | undefined, voice: VoiceModeControls, t: Translate): string {
  if (!kind) return "";
  if (kind === "muted") return t("voice.mode.state.muted");
  if (kind === "unmuted") return t("voice.mode.state.listening");
  if (kind === "ended") return endMessage(voice, t) ?? t("voice.mode.ended.user");
  return t(STATES[kind]);
}

/** Options of `voiceControlProps`. */
export interface VoiceControlPropsOptions {
  /** The chat's translate function (`useAgentChat().t`, or the chat context's). */
  t: Translate;
}

/**
 * The props a voice control gets from the voice-mode controls, worded in the page's language: the same props
 * `VoiceControl` uses.
 *
 * @example
 * const props = voiceControlProps(voice, { t: chat.t });
 */
export function voiceControlProps(voice: VoiceModeControls, options: VoiceControlPropsOptions): VoiceControlProps;
/** @deprecated Pass one options object: `voiceControlProps(voice, { t })`. */
export function voiceControlProps(voice: VoiceModeControls, t: Translate): VoiceControlProps;
export function voiceControlProps(voice: VoiceModeControls, options: VoiceControlPropsOptions | Translate): VoiceControlProps {
  if (typeof options === "function") {
    warnDeprecated({
      api: "voiceControlProps(voice, t)",
      use: "pass one options object, voiceControlProps(voice, { t })",
      anchor: "voice-props-helpers",
    });
    return wordVoiceControl(voice, options);
  }
  return wordVoiceControl(voice, options.t);
}

/** `voiceControlProps` with the translate function. */
function wordVoiceControl(voice: VoiceModeControls, t: Translate): VoiceControlProps {
  const { state, muted } = voice;
  const label = t(state === "idle" ? "voice.mode.start" : "voice.mode.end");
  return {
    state,
    muted,
    toggle: voice.toggle,
    toggleMute: () => voice.mute(!muted),
    level: voice.level,
    outputLevel: voice.outputLevel ?? (() => undefined),
    end: () => voice.end("user"),
    endLabel: t("voice.mode.hangUp"),
    label,
    hint: unavailableReason(voice.status, t) ?? label,
    stateLabel: state === "idle" ? "" : muted ? t("voice.mode.state.muted") : t(STATES[state]),
    muteLabel: t(muted ? "voice.mode.unmute" : "voice.mode.mute"),
    unavailable: voice.status?.state === "unavailable",
    message: state === "idle" ? endMessage(voice, t) : null,
    announcement: announcementText(voice.announcement?.kind, voice, t),
  };
}

/** One bar of the orb's wave: its key and the custom properties its classes read. */
export interface WaveBar {
  /** The bar's index, 0–4 (a stable key). */
  index: number;
  /**
   * `--wa-chat-wave-i` (its index, for an app's own CSS), `--wa-chat-wave-share` (how much of the level this bar shows: the middle one all of it), `--wa-chat-wave-scale`
   * (its height with a level), `--wa-chat-wave-still` (its height under reduced motion) and
   * `--wa-chat-wave-animation` (its own swing when there is no level to follow, offset per bar).
   */
  style: CSSProperties;
}

/** The orb's five bars, the middle ones tallest. */
const BARS = [0, 1, 2, 3, 4] as const;

/** The wave bars' styles; the swing is slower while connecting or thinking. */
export function waveBars(state: VoiceModeState): WaveBar[] {
  const duration =
    state === "connecting" || state === "thinking"
      ? "calc(var(--wa-chat--motion-duration-wave) * 1.5)"
      : "var(--wa-chat--motion-duration-wave)";
  return BARS.map((index) => {
    const share = 1 - (index - 2) * (index - 2) * 0.15;
    return {
      index,
      style: {
        "--wa-chat-wave-i": index,
        "--wa-chat-wave-share": share,
        "--wa-chat-wave-scale": `calc(0.2 + var(--wa-chat-mic-level, 0) * ${0.8 * share})`,
        "--wa-chat-wave-still": 0.3 + 0.4 * share,
        "--wa-chat-wave-animation": `wa-chat-wave ${duration} ease-in-out calc(${index} * var(--wa-chat--motion-duration-wave) / -5) infinite alternate`,
      } as CSSProperties,
    };
  });
}

/** Options of `useVoiceControl`. */
export interface UseVoiceControlOptions {
  /** The voice-mode controls (`useVoiceMode`). */
  voice: VoiceModeControls;
}

/** What `useVoiceControl` returns: the slot's props and what the built-in control's markup reads. */
export interface VoiceControlState {
  /** The props a replacement (`components.VoiceControl`) gets; the built-in control reads them too. */
  props: VoiceControlProps;
  /** A session runs: the orb, the state, mute and End; else the Start button. */
  active: boolean;
  /** The orb's wave follows a measured level (the person listening unmuted, or an engine that reports its voice). */
  measured: boolean;
  /** The mute button's accessible name: "Mute microphone" whatever the state, with `aria-pressed` (UX review V1). */
  muteName: string;
  /** The state words' element id: End and mute are described by it (UX review V7). */
  stateId: string;
  /** The wave's bars. */
  bars: WaveBar[];
  /** The control's root: where Start and End are found for the focus hand-over. */
  rootRef: RefObject<HTMLSpanElement | null>;
  /** The orb (or nothing while idle): the meter writes its level there. */
  meterRef: RefObject<HTMLSpanElement | null>;
  /** Spread on the root: tracks whether Start / End had focus when it left the page. */
  focusProps: { onFocus(e: FocusEvent<HTMLElement>): void; onBlur(e: FocusEvent<HTMLElement>): void };
}

/** The part name of Start and End (one at a time), for the focus hand-over. */
const PRESSABLE = '[data-wa-part="voiceButton"]';

/**
 * The voice control's state, meter and focus hand-over. Start and End are two buttons: the one pressed leaves the
 * page, so focus moves to the other, else it falls to the body (and Escape, which ends voice mode only from inside the
 * chat, stops working).
 */
export function useVoiceControl({ voice }: UseVoiceControlOptions): VoiceControlState {
  const ctx = useChatContext();
  const props = voiceControlProps(voice, { t: ctx.t });
  const custom = !!ctx.components.VoiceControl;
  const active = props.state !== "idle";
  const listening = props.state === "listening" && !props.muted;
  const speaking = props.state === "speaking";

  // ---------- 1. one meter: the orb's wave follows whoever talks (a steady wave when the engine has no level) ----------
  const meterRef = useRef<HTMLSpanElement>(null);
  const { level, outputLevel } = props;
  const waveLevel = useCallback(() => (speaking ? (outputLevel() ?? 0) : level()), [speaking, level, outputLevel]);
  const measured = listening || (speaking && outputLevel() !== undefined);
  useLevelMeter(meterRef, waveLevel, measured && !custom);

  // ---------- 2. focus hand-over between Start and End ----------
  const rootRef = useRef<HTMLSpanElement>(null);
  // whether Start / End had focus when it left (a removed element fires no blur, so this stays true then)
  const hadFocus = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when Start and End swap (`active`), reading refs
  useEffect(() => {
    const el = rootRef.current?.querySelector<HTMLElement>(PRESSABLE);
    if (!el) return;
    const root = el.getRootNode() as Document | ShadowRoot;
    const focused = root.activeElement;
    if (hadFocus.current && (!focused || focused === el.ownerDocument.body || !focused.isConnected)) el.focus();
  }, [active]);
  const focusProps = {
    onFocus: (e: FocusEvent<HTMLElement>) => {
      hadFocus.current = (e.target as Element).matches(PRESSABLE);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if ((e.target as Element).matches(PRESSABLE)) hadFocus.current = false;
    },
  };

  const stateId = useId();
  return {
    props,
    active,
    measured,
    muteName: ctx.t("voice.mode.mute"),
    stateId,
    bars: waveBars(props.state),
    rootRef,
    meterRef,
    focusProps,
  };
}
