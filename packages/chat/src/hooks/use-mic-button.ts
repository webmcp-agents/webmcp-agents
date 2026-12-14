/**
 * The microphone button's logic (design D7): the props a microphone gets from the dictation controls
 * (`micButtonProps`, public through `components/MicButton`), the level meter, and the press. `MicButton` renders what
 * this returns; `components.MicButton` gets its `props`.
 */
import { type CSSProperties, type RefObject, useRef } from "react";
import { useChatContext } from "../customize/context";
import { warnDeprecated } from "../dev";
import type { MessageKey, Translate } from "../customize/types";
import { unavailableReason } from "../lib/unavailable-reason";
import { AUTO_LANGUAGE, languageName } from "../voice/language";
import { useLevelMeter } from "../voice/level";
import type { DictationControls, DictationState } from "../voice/use-dictation";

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
  /**
   * The button's tooltip: `label`, or why dictation cannot run here when `unavailable` (not set up, a language the
   * transcriber lacks), so a disabled button explains itself on hover and focus.
   */
  hint: string;
  /** What to tell the person after a failed press (blocked, no microphone, the reason it is unavailable), or null. */
  message: string | null;
  /** The live region's text: "Listening…" / "Stopped listening." / "Dictation discarded.", once each. */
  announcement: string;
}

/** The catalog key of a state's words. */
const LABELS: Record<DictationState, MessageKey> = {
  idle: "voice.mic.start",
  preparing: "voice.mic.preparing",
  listening: "voice.mic.stop",
  stopping: "voice.mic.stopping",
};

/** Options of `micButtonProps`. */
export interface MicButtonPropsOptions {
  /** The chat's translate function (`useAgentChat().t`, or the chat context's): the words and their language. */
  t: Translate;
  /** The page's language, for naming another one ("Arabic"). Default: `t.locale`. */
  locale?: string;
  /** The spoken language, for "doesn't support Arabic". Default: the dictation's own (`dictation.language`). */
  language?: string;
  /** The transcriber's name, for "Whisper base doesn't support Arabic". Default: `dictation.name`. */
  name?: string;
}

/**
 * The props a microphone button gets from the dictation controls, worded in the page's language: the same props
 * `MicButton` uses.
 *
 * @example
 * const props = micButtonProps(dictation, { t: chat.t });
 */
export function micButtonProps(dictation: DictationControls, options: MicButtonPropsOptions): MicButtonProps;
/**
 * @deprecated Pass one options object: `micButtonProps(dictation, { t, locale, language, name })` (each but `t` read
 * from the controls when left out).
 */
export function micButtonProps(dictation: DictationControls, t: Translate, locale: string, language: string, name?: string): MicButtonProps;
export function micButtonProps(
  dictation: DictationControls,
  options: MicButtonPropsOptions | Translate,
  ...rest: [locale?: string, language?: string, name?: string]
): MicButtonProps {
  if (typeof options === "function") {
    warnDeprecated({
      api: "micButtonProps(dictation, t, locale, language, name)",
      use: "pass one options object, micButtonProps(dictation, { t }): the language and the model's name come from the controls",
      anchor: "voice-props-helpers",
    });
    const [locale, language, name] = rest;
    return wordMicButton(dictation, { t: options, locale, language, name });
  }
  return wordMicButton(dictation, options);
}

/** `micButtonProps` on its options object. */
function wordMicButton(dictation: DictationControls, options: MicButtonPropsOptions): MicButtonProps {
  const { t } = options;
  const locale = options.locale ?? t.locale;
  const own = options.language ?? dictation.language;
  const language = !own || own === AUTO_LANGUAGE ? locale : own;
  const name = options.name ?? dictation.name;
  const { state, error, status } = dictation;
  const unsupported = (): string =>
    t("voice.languageUnsupported", { model: name ?? t("voice.download.fallbackModel"), language: languageName(language, locale) });
  let message: string | null = null;
  if (error === "voice_language_unsupported") message = unsupported();
  else if (error) message = t(`errors.${error}` as MessageKey);
  const kind = dictation.announcement?.kind;
  return {
    state,
    toggle: dictation.toggle,
    level: dictation.level,
    label: t(LABELS[state]),
    hint: unavailableReason(status, t) ?? (dictation.languageSupported ? t(LABELS[state]) : unsupported()),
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

/**
 * The style a level ring reads: two custom properties computed from `--wa-chat-mic-level`, which `useLevelMeter`
 * writes on the same element once per frame (unset under reduced motion, so the ring holds still).
 */
export const LEVEL_RING_STYLE = {
  "--wa-chat-level-scale": "calc(1 + var(--wa-chat-mic-level, 0) * 0.3)",
  "--wa-chat-level-opacity": "calc(0.35 + var(--wa-chat-mic-level, 0) * 0.65)",
} as CSSProperties;

/** Options of `useMicButton`: what `<AgentChat>` hands the microphone. */
export interface UseMicButtonOptions {
  /** The dictation controls (`useDictation`). */
  dictation: DictationControls;
  /** The spoken language (BCP 47), for "doesn't support Arabic". Default: the dictation's. */
  language?: string;
  /** The transcriber's name. Default: the dictation's (`dictation.name`). */
  name?: string;
}

/** What `useMicButton` returns: the slot's props and what the built-in button's markup reads. */
export interface MicButtonState {
  /** The props a replacement (`components.MicButton`) gets; the built-in button reads them too. */
  props: MicButtonProps;
  /**
   * The button's accessible name: the same whatever the state ("Dictate"), so a screen reader hears one name with
   * "pressed" (UX review V1). The state's own words (`props.label`) are the tooltip.
   */
  name: string;
  /** Listening or finishing the last words: `aria-pressed`. */
  pressed: boolean;
  /** Opening the microphone or finishing: `aria-busy`. */
  busy: boolean;
  /** A press does nothing useful now (unavailable, or finishing): `aria-disabled`. The press still says why. */
  disabled: boolean;
  /** The level ring is shown (listening). */
  listening: boolean;
  /** The press: toggles dictation, except while it finishes. Call it from the press itself. */
  press(): void;
  /** The level ring's element (the meter writes its level there). */
  meterRef: RefObject<HTMLSpanElement | null>;
  /** The level ring's style. */
  levelStyle: CSSProperties;
}

/** The microphone button's state and press, and its level meter (off when the app replaced the button). */
export function useMicButton({ dictation, language, name }: UseMicButtonOptions): MicButtonState {
  const ctx = useChatContext();
  const props = micButtonProps(dictation, { t: ctx.t, locale: ctx.locale, language, name });
  const meterRef = useRef<HTMLSpanElement>(null);
  const listening = props.state === "listening";
  useLevelMeter(meterRef, props.level, listening && !ctx.components.MicButton);
  const stopping = props.state === "stopping";
  return {
    props,
    name: ctx.t("voice.mic.start"),
    pressed: listening || stopping,
    busy: props.state === "preparing" || stopping,
    disabled: props.unavailable || stopping,
    listening,
    press: () => {
      if (!stopping) props.toggle();
    },
    meterRef,
    levelStyle: LEVEL_RING_STYLE,
  };
}
