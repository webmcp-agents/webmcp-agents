/**
 * The voice-mode control (D38, R-VOICE-1, R-VOICE-2): one button that starts and ends the session, the state in words
 * (connecting, listening, thinking, speaking), mute, the input level while listening (none under reduced motion), each
 * change said once to assistive technology, and why the last session ended with the same button to start again.
 * `components.VoiceControl` replaces it.
 */
import { useRef } from "react";
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import type { MessageKey, Translate } from "../customize/types";
import { useLevelMeter } from "../voice/level";
import type { VoiceModeAnnouncement, VoiceModeControls, VoiceModeState } from "../voice/voice-mode/use-voice-mode";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";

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
  /** The button's accessible name for its state ("Start voice mode", "End voice mode"), in the page's language. */
  label: string;
  /** The state in words ("Listening", "Muted"…), shown next to the button while a session runs; "" when idle. */
  stateLabel: string;
  /** The mute button's accessible name ("Mute microphone" / "Unmute microphone"). */
  muteLabel: string;
  /** The engine cannot run here (a language it lacks, a missing package, an endpoint not set up): `aria-disabled`. */
  unavailable: boolean;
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

/** The props a voice control gets from the voice-mode controls, worded in the page's language. */
export function voiceControlProps(voice: VoiceModeControls, t: Translate): VoiceControlProps {
  const { state, muted } = voice;
  return {
    state,
    muted,
    toggle: voice.toggle,
    toggleMute: () => voice.mute(!muted),
    level: voice.level,
    label: t(state === "idle" ? "voice.mode.start" : "voice.mode.end"),
    stateLabel: state === "idle" ? "" : muted ? t("voice.mode.state.muted") : t(STATES[state]),
    muteLabel: t(muted ? "voice.mode.unmute" : "voice.mode.mute"),
    unavailable: voice.status?.state === "unavailable",
    message: state === "idle" ? endMessage(voice, t) : null,
    announcement: announcementText(voice.announcement?.kind, voice, t),
  };
}

/** The built-in voice-mode control, or the app's `components.VoiceControl`. */
export function VoiceControl({ voice }: { voice: VoiceModeControls }) {
  const ctx = useChatContext();
  const part = usePart();
  const props = voiceControlProps(voice, ctx.t);
  const meter = useRef<HTMLSpanElement>(null);
  const listening = props.state === "listening" && !props.muted;
  useLevelMeter(meter, props.level, listening && !ctx.components.VoiceControl);
  const Custom = ctx.components.VoiceControl;
  if (Custom) {
    const slot = slotProps(ctx, "voice", "wa-chat__voice");
    return <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": props.state } }} {...props} />;
  }
  const active = props.state !== "idle";
  return (
    <span {...part("voice", "wa-chat__voice")} data-state={props.state} data-muted={props.muted || undefined}>
      <button
        type="button"
        {...part("voiceButton", "wa-chat__voice-button")}
        data-state={props.state}
        aria-label={props.label}
        aria-pressed={active}
        aria-disabled={(!active && props.unavailable) || undefined}
        aria-busy={props.state === "connecting" || undefined}
        title={props.label}
        onClick={() => {
          if (active || !props.unavailable) props.toggle();
        }}
      >
        <Icon name="voice" />
        <span ref={meter} {...part("voiceLevel", "wa-chat__voice-level")} aria-hidden="true" />
      </button>
      {active && (
        <>
          <span {...part("voiceState", "wa-chat__voice-state")} data-state={props.state}>
            {props.stateLabel}
          </span>
          <button
            type="button"
            {...part("voiceMute", "wa-chat__voice-mute")}
            aria-pressed={props.muted}
            aria-label={props.muteLabel}
            title={props.muteLabel}
            onClick={props.toggleMute}
          >
            <Icon name={props.muted ? "micOff" : "mic"} />
          </button>
        </>
      )}
      {props.message && (
        <span {...part("voiceStatus", "wa-chat__voice-status")} role="alert">
          {props.message}
        </span>
      )}
      <span {...part("announcer")} role="status" aria-live="polite" style={SR_ONLY}>
        {props.announcement}
      </span>
    </span>
  );
}

/**
 * Voice mode's download offer (R-VOICE-12): one card for every model the engine would fetch, each named with its size,
 * nothing fetched until the person agrees, Cancel back to idle, Retry after a failure. Starting needs one more press
 * once the models are here (the microphone and the audio are asked for in a press).
 */
export function VoiceModeDownload({ voice }: { voice: VoiceModeControls }) {
  const { t } = useChatContext();
  const { card, bytes, start, cancel } = voice.download;
  if (!card) return null;
  const models = voice.downloads
    .map((m) => (m.bytes ? t("voice.mode.download.item", { model: m.label, size: t.format.bytes(m.bytes) }) : m.label))
    .join(", ");
  return (
    <DownloadCard
      status={card}
      bytes={bytes}
      onDownload={start}
      onCancel={cancel}
      title={t("voice.mode.download.offer", { models: models || t("voice.mode.download.fallbackModels") })}
      privacy={t("voice.mode.download.privacy")}
    />
  );
}
