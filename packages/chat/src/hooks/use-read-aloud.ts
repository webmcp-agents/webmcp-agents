/**
 * The read-aloud button's logic (design D7): the props a reply's speaker button gets from the read-aloud controls
 * (`readAloudProps`, public through `components/ReadAloud`) and what the built-in button reads. `ReadAloud` renders
 * what `useReadAloudButton` returns; `components.ReadAloud` gets its `props`. (Not `useReadAloud`, the controls
 * themselves, which live in `voice/read-aloud`.)
 */
import { useChatContext } from "../customize/context";
import { warnDeprecated } from "../dev";
import type { IconName, MessageKey, Translate } from "../customize/types";
import type { AgentMessage } from "../types";
import { languageName } from "../voice/language";
import type { ReadAloudControls, ReadAloudState } from "../voice/read-aloud";

/** What a message's read-aloud button shows and does: the built-in one's props, and a replacement's (with `PartProps`). */
export interface ReadAloudProps {
  /** The message the button reads. */
  message: AgentMessage;
  /** Where reading this message is. */
  state: ReadAloudState;
  /** The press: read this message (stopping any other), or stop it. Call it from the click itself. */
  toggle(): void;
  /** The button's accessible name for its state, in the page's language ("Read aloud", "Stop reading"). */
  label: string;
  /** The tooltip: the label and that the voice is generated. */
  hint: string;
  /** The speaker cannot read here (a language it lacks, an endpoint not set up): `aria-disabled`. */
  unavailable: boolean;
  /** Why the last press on this message failed, or null. */
  failure: string | null;
}

/** The catalog key of a state's words. */
const LABELS: Record<ReadAloudState, MessageKey> = {
  idle: "voice.read.start",
  preparing: "voice.read.preparing",
  playing: "voice.read.stop",
};

/** Options of `readAloudProps`. */
export interface ReadAloudPropsOptions {
  /** The reply the button reads. */
  message: AgentMessage;
  /** The chat's translate function (`useAgentChat().t`, or the chat context's). */
  t: Translate;
  /** The page's language, for naming another one ("Arabic"). Default: `t.locale`. */
  locale?: string;
  /** The spoken language, for "No voice can read Arabic aloud here". Default: the controls' (`read.language`). */
  language?: string;
}

/**
 * The props a message's read-aloud button gets from the controls, worded in the page's language: the same props
 * `ReadAloud` uses.
 *
 * @example
 * const props = readAloudProps(read, { message, t: chat.t });
 */
export function readAloudProps(read: ReadAloudControls, options: ReadAloudPropsOptions): ReadAloudProps;
/** @deprecated Pass one options object: `readAloudProps(read, { message, t, locale, language })`. */
export function readAloudProps(
  read: ReadAloudControls,
  message: AgentMessage,
  t: Translate,
  locale: string,
  language: string,
): ReadAloudProps;
export function readAloudProps(
  read: ReadAloudControls,
  options: ReadAloudPropsOptions | AgentMessage,
  ...rest: [t?: Translate, locale?: string, language?: string]
): ReadAloudProps {
  if (!("message" in options && "t" in options)) {
    warnDeprecated({
      api: "readAloudProps(read, message, t, locale, language)",
      use: "pass one options object, readAloudProps(read, { message, t }): the language comes from the controls",
      anchor: "voice-props-helpers",
    });
    const [t, locale, language] = rest;
    return wordReadAloud(read, { message: options as AgentMessage, t: t!, locale, language });
  }
  return wordReadAloud(read, options);
}

/** `readAloudProps` on its options object. */
function wordReadAloud(read: ReadAloudControls, { message, t, ...options }: ReadAloudPropsOptions): ReadAloudProps {
  const locale = options.locale ?? t.locale;
  const language = options.language ?? read.language ?? locale;
  const state = read.stateOf(message.id);
  const code = read.error?.messageId === message.id ? read.error.code : null;
  const failure =
    code === "speech_language"
      ? t("voice.read.unsupported", { language: languageName(language, locale) })
      : code
        ? t(`errors.${code}` as MessageKey)
        : null;
  const label = t(LABELS[state]);
  return {
    message,
    state,
    toggle: () => read.toggle(message),
    label,
    hint: `${label} · ${t("voice.read.generated")}`,
    unavailable: read.status?.state === "unavailable" || !read.languageSupported,
    failure,
  };
}

/** Options of `useReadAloudButton`: what the message list hands a reply's speaker button. */
export interface UseReadAloudButtonOptions {
  /** The read-aloud controls (`useReadAloud`). */
  read: ReadAloudControls;
  /** The reply the button reads. */
  message: AgentMessage;
  /** The spoken language (BCP 47), for "No voice can read Arabic aloud here". Default: the controls' (`read.language`). */
  language?: string;
}

/** What `useReadAloudButton` returns: the slot's props and what the built-in button's markup reads. */
export interface ReadAloudButtonState {
  /** The props a replacement (`components.ReadAloud`) gets; the built-in button reads them too. */
  props: ReadAloudProps;
  /**
   * The button's accessible name: "Read aloud" whatever the state, with `aria-pressed` saying whether it reads (UX
   * review V1). The state's own words and "Generated voice" are the tooltip (`props.hint`).
   */
  name: string;
  /** Preparing or playing: `aria-pressed`. */
  pressed: boolean;
  /** Preparing the voice: `aria-busy`. */
  busy: boolean;
  /** The speaker cannot read here and nothing plays: `aria-disabled` (a press still says why). */
  disabled: boolean;
  /** The icon: the speaker, or stop while it reads. */
  icon: IconName;
}

/** A reply's read-aloud button: its props, name and states. */
export function useReadAloudButton({ read, message, language }: UseReadAloudButtonOptions): ReadAloudButtonState {
  const ctx = useChatContext();
  const props = readAloudProps(read, { message, t: ctx.t, locale: ctx.locale, language });
  const pressed = props.state !== "idle";
  return {
    props,
    name: ctx.t("voice.read.start"),
    pressed,
    busy: props.state === "preparing",
    disabled: props.unavailable && !pressed,
    icon: pressed ? "stop" : "speaker",
  };
}
