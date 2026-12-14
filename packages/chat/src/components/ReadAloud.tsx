/**
 * Read-aloud's speaker button on a finished reply (D38, R-TTS-1, R-TTS-10): idle, preparing, playing; pressed while it
 * reads; the tooltip says what a press does and that the voice is generated; a failure in the page's language with the
 * button left usable. `components.ReadAloud` replaces it. Markup only: the logic is `hooks/use-read-aloud.ts`
 * (design D7).
 */
import { slotProps, useChatContext, usePart } from "../customize/context";
import { warnDeprecated } from "../dev";
import { type ReadAloudButtonState, useReadAloudButton } from "../hooks/use-read-aloud";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import type { AgentMessage } from "../types";
import type { ReadAloudControls } from "../voice/read-aloud";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";
import { READ_PRESSED, VOICE_BUTTON } from "./voice-looks";

export type { ReadAloudProps } from "../hooks/use-read-aloud";
export { readAloudProps } from "../hooks/use-read-aloud";

/** Props of `ReadAloud`. */
export interface ReadAloudComponentProps {
  /** The read-aloud controls (`useReadAloud`): the state and the language come from them. */
  read: ReadAloudControls;
  /** The reply it reads. */
  message: AgentMessage;
  /** The spoken language, for "No voice can read Arabic aloud here". Default: `read.language`. */
  language?: string;
  /**
   * Show the voice's download card under the button when this message's press offered it. `false` when the card is
   * placed elsewhere (`<AgentChat>` shows one under the conversation). Default true.
   */
  downloadCard?: boolean;
}

/**
 * One message's read-aloud slot (design D8): calls `useReadAloudButton` once, then renders the app's
 * `components.ReadAloud` with its props, else the built-in `ReadAloudView`; then the voice's download card, when this
 * message's press offered it.
 */
export function ReadAloud({ read, message, language, downloadCard = true }: ReadAloudComponentProps) {
  const ctx = useChatContext();
  const state = useReadAloudButton({ read, message, language });
  const Custom = ctx.components.ReadAloud;
  const card = downloadCard && read.offeredFor === message.id ? <ReadAloudCard read={read} /> : null;
  if (Custom) {
    const slot = slotProps(ctx, "readAloud", "wa-chat__read");
    return (
      <>
        <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": state.props.state } }} {...state.props} />
        {card}
      </>
    );
  }
  return (
    <>
      <ReadAloudView {...state} />
      {card}
    </>
  );
}

/**
 * The built-in read-aloud button, markup only: the reply's action row with a 32 px toggle (44 px under a coarse
 * pointer) named "Read aloud" with `aria-pressed`, its tooltip, and the failure line.
 */
export function ReadAloudView({ props, name, pressed, busy, disabled, icon }: ReadAloudButtonState) {
  const part = usePart();
  const root = part("readAloud", "wa-chat__read");
  const button = part("readAloudButton", "wa-chat__read-button");
  const status = part("readAloudStatus", "wa-chat__read-status");
  const tooltip = part("tooltip");
  return (
    <span {...root} className={cn("wa:flex wa:flex-wrap wa:items-center wa:gap-sm", root.className)} data-state={props.state}>
      <TooltipTrigger>
        <Button
          {...button}
          className={cn(VOICE_BUTTON, READ_PRESSED, "wa:size-control-sm", button.className)}
          variant="ghost"
          size="icon"
          data-state={props.state}
          aria-label={name}
          aria-pressed={pressed}
          aria-disabled={disabled || undefined}
          aria-busy={busy || undefined}
          onPress={props.toggle}
        >
          <Icon name={icon} />
        </Button>
        <Tooltip {...tooltip}>{props.hint}</Tooltip>
      </TooltipTrigger>
      {props.failure && (
        <span {...status} className={cn("wa:text-small wa:text-destructive", status.className)} role="alert">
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
export function ReadAloudCard({ read }: { read: ReadAloudControls }) {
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
      onDismiss={cancel}
      title={t("voice.read.offer", { size: size ? t.format.bytes(size) : "" })}
      privacy={t("voice.read.privacy")}
    />
  );
}

/**
 * The on-device voice's download card.
 *
 * @deprecated `ReadAloud` shows its own card under the message whose press offered it (`downloadCard`, on by default).
 */
export function ReadAloudDownload(props: { read: ReadAloudControls }) {
  warnDeprecated({ api: "ReadAloudDownload", use: "ReadAloud shows its own download card", anchor: "voice-download-cards" });
  return <ReadAloudCard {...props} />;
}
