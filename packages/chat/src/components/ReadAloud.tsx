/**
 * Read-aloud's speaker button on a finished reply (D38, R-TTS-1, R-TTS-10): idle, preparing, playing; pressed while it
 * reads, its accessible name saying what a press does ("Read aloud", "Stop reading"); the tooltip says the voice is
 * generated; a failure in the page's language with the button left usable. `components.ReadAloud` replaces it.
 */
import { slotProps, useChatContext, usePart } from "../customize/context";
import type { MessageKey, Translate } from "../customize/types";
import type { AgentMessage } from "../types";
import { languageName } from "../voice/language";
import type { ReadAloudControls, ReadAloudState } from "../voice/read-aloud";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";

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

/** The catalog key of a state's accessible name. */
const LABELS: Record<ReadAloudState, MessageKey> = {
  idle: "voice.read.start",
  preparing: "voice.read.preparing",
  playing: "voice.read.stop",
};

/** The props a message's read-aloud button gets from the controls, worded in the page's language. */
export function readAloudProps(
  read: ReadAloudControls,
  message: AgentMessage,
  t: Translate,
  locale: string,
  language: string,
): ReadAloudProps {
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

/** The built-in read-aloud button of one message, or the app's `components.ReadAloud`. */
export function ReadAloud({ read, message, language }: { read: ReadAloudControls; message: AgentMessage; language: string }) {
  const ctx = useChatContext();
  const part = usePart();
  const props = readAloudProps(read, message, ctx.t, ctx.locale, language);
  const Custom = ctx.components.ReadAloud;
  if (Custom) {
    const slot = slotProps(ctx, "readAloud", "wa-chat__read");
    return <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": props.state } }} {...props} />;
  }
  const playing = props.state !== "idle";
  return (
    <span {...part("readAloud", "wa-chat__read")} data-state={props.state}>
      <button
        type="button"
        {...part("readAloudButton", "wa-chat__read-button")}
        data-state={props.state}
        aria-label={props.label}
        aria-pressed={playing}
        aria-disabled={(props.unavailable && !playing) || undefined}
        aria-busy={props.state === "preparing" || undefined}
        title={props.hint}
        onClick={props.toggle}
      >
        <Icon name={playing ? "stop" : "speaker"} />
      </button>
      {props.failure && (
        <span {...part("readAloudStatus", "wa-chat__read-status")} role="alert">
          {props.failure}
        </span>
      )}
    </span>
  );
}

/**
 * The on-device voice's download offer, progress and failure, through the chat's own `DownloadCard` (R-TTS-6): the
 * size, nothing fetched until the person agrees, Cancel back to idle, Retry after a failure. Reading starts on the
 * person's next press, never on its own (R-TTS-9).
 */
export function ReadAloudDownload({ read }: { read: ReadAloudControls }) {
  const { t } = useChatContext();
  const { card, bytes, start, cancel } = read.download;
  if (!card) return null;
  const size = bytes ?? (card.state === "needs-download" ? card.bytes : undefined);
  return (
    <DownloadCard
      status={card}
      bytes={bytes}
      onDownload={start}
      onCancel={cancel}
      title={t("voice.read.offer", { size: size ? t.format.bytes(size) : "" })}
      privacy={t("voice.read.privacy")}
    />
  );
}
