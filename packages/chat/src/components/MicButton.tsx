/**
 * The composer's microphone (D38, R-STT-10): idle, preparing, listening, stopping; pressed while it listens; a level
 * meter that moves with the voice (none under reduced motion); "listening" and "stopped" said once each to assistive
 * technology; failures in the page's language with the button left usable. `components.MicButton` replaces it.
 */
import { useRef } from "react";
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import type { MessageKey, Translate } from "../customize/types";
import { languageName } from "../voice/language";
import { useLevelMeter } from "../voice/level";
import type { DictationControls, DictationState } from "../voice/use-dictation";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";

/** What the microphone button shows and does: the built-in one's props, and a replacement's (with `PartProps`). */
export interface MicButtonProps {
  /** Where dictation is. */
  state: DictationState;
  /** The press: start when idle (opens the microphone in this gesture), stop otherwise. */
  toggle(): void;
  /** The input level now, 0–1. Poll it once per frame while `state` is `listening` (skip under reduced motion). */
  level(): number;
  /** The button's accessible name for its state, in the page's language ("Dictate", "Stop dictating"…). */
  label: string;
  /** The transcriber cannot run here (a language it lacks, no WebGPU, an endpoint not set up): `aria-disabled`. */
  unavailable: boolean;
  /** What to tell the person after a failed press (blocked, no microphone, the reason it is unavailable), or null. */
  message: string | null;
  /** The live region's text: "Listening…" / "Stopped listening." / "Dictation discarded.", once each. */
  announcement: string;
}

/** The catalog key of a state's accessible name. */
const LABELS: Record<DictationState, MessageKey> = {
  idle: "voice.mic.start",
  preparing: "voice.mic.preparing",
  listening: "voice.mic.stop",
  stopping: "voice.mic.stopping",
};

/**
 * The props a microphone button gets from the dictation controls, worded in the page's language. `name`: the
 * transcriber's name, for "Whisper base doesn't support Arabic".
 */
export function micButtonProps(
  dictation: DictationControls,
  t: Translate,
  locale: string,
  language: string,
  name?: string,
): MicButtonProps {
  const { state, error, status } = dictation;
  let message: string | null = null;
  if (error === "voice_language_unsupported")
    message = t("voice.languageUnsupported", {
      model: name ?? t("voice.download.fallbackModel"),
      language: languageName(language, locale),
    });
  else if (error) message = t(`errors.${error}` as MessageKey);
  const kind = dictation.announcement?.kind;
  return {
    state,
    toggle: dictation.toggle,
    level: dictation.level,
    label: t(LABELS[state]),
    unavailable: status?.state === "unavailable" || !dictation.languageSupported,
    message,
    announcement:
      kind === "started"
        ? t("voice.mic.started")
        : kind === "stopped"
          ? t("voice.mic.stopped")
          : kind === "discarded"
            ? t("voice.mic.discarded")
            : "",
  };
}

/** The built-in microphone button, or the app's `components.MicButton`. */
export function MicButton({ dictation, language, name }: { dictation: DictationControls; language: string; name?: string }) {
  const ctx = useChatContext();
  const part = usePart();
  const props = micButtonProps(dictation, ctx.t, ctx.locale, language, name);
  const meter = useRef<HTMLSpanElement>(null);
  const listening = props.state === "listening";
  useLevelMeter(meter, props.level, listening && !ctx.components.MicButton);
  const Custom = ctx.components.MicButton;
  if (Custom) {
    const slot = slotProps(ctx, "micButton", "wa-chat__mic");
    return <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": props.state } }} {...props} />;
  }
  return (
    <span {...part("mic", "wa-chat__mic-wrap")} data-state={props.state}>
      <button
        type="button"
        {...part("micButton", "wa-chat__mic")}
        data-state={props.state}
        aria-label={props.label}
        aria-pressed={listening || props.state === "stopping"}
        aria-disabled={props.unavailable || props.state === "stopping" || undefined}
        aria-busy={props.state === "preparing" || props.state === "stopping" || undefined}
        title={props.label}
        onClick={() => {
          if (props.state !== "stopping") props.toggle();
        }}
      >
        <Icon name="mic" />
        <span ref={meter} {...part("micLevel", "wa-chat__mic-level")} aria-hidden="true" />
      </button>
      {props.message && (
        <span {...part("micStatus", "wa-chat__mic-status")} role="alert">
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
 * The dictation model's download offer, progress and failure, through the chat's own `DownloadCard` (R-STT-5): the
 * model's name and size, nothing fetched until the person agrees, Cancel back to idle, Retry after a failure.
 */
export function DictationDownload({ dictation, name }: { dictation: DictationControls; name?: string }) {
  const { t } = useChatContext();
  const { card, bytes, start, cancel } = dictation.download;
  if (!card) return null;
  return (
    <DownloadCard
      status={card}
      bytes={bytes}
      onDownload={start}
      onCancel={cancel}
      title={t("voice.download.offer", { model: name ?? t("voice.download.fallbackModel") })}
      privacy={t("voice.download.privacy")}
    />
  );
}
