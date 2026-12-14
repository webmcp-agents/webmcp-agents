/**
 * The composer's microphone (D38, R-STT-10): idle, preparing, listening, stopping; pressed while it listens; a level
 * meter that moves with the voice (none under reduced motion); "listening" and "stopped" said once each to assistive
 * technology; failures in the page's language with the button left usable. `components.MicButton` replaces it.
 * Markup only: the logic is `hooks/use-mic-button.ts` (design D7).
 */
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import { warnDeprecated } from "../dev";
import { type MicButtonState, useMicButton } from "../hooks/use-mic-button";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import { DownloadCard } from "./DownloadCard";
import type { DictationControls } from "../voice/use-dictation";
import { Icon } from "./icons";
import { LEVEL_RING, LEVEL_RING_ON, MIC_PRESSED, VOICE_BUTTON, VOICE_STATUS } from "./voice-looks";

export type { MicButtonProps } from "../hooks/use-mic-button";
export { micButtonProps } from "../hooks/use-mic-button";

/** Props of `MicButton`. */
export interface MicButtonComponentProps {
  /** The dictation controls (`useDictation`): the state, the language and the model's name come from them. */
  dictation: DictationControls;
  /** The spoken language, for "doesn't support Arabic". Default: `dictation.language`. */
  language?: string;
  /** The transcriber's name. Default: `dictation.name`. */
  name?: string;
  /**
   * Show the model's download card when a press offers it (in the chat's language, naming the model), right after the
   * button. `false` when the card is placed elsewhere (`<AgentChat>` shows it above the message box). Default true.
   */
  downloadCard?: boolean;
}

/**
 * The microphone's slot (design D8): calls `useMicButton` once, then renders the app's `components.MicButton` with its
 * props, else the built-in `MicButtonView`; then its download card, when a press offered the model's download.
 */
export function MicButton({ dictation, language, name, downloadCard = true }: MicButtonComponentProps) {
  const ctx = useChatContext();
  const state = useMicButton({ dictation, language, name });
  const Custom = ctx.components.MicButton;
  const card = downloadCard ? <DictationCard dictation={dictation} name={name} /> : null;
  if (Custom) {
    const slot = slotProps(ctx, "micButton", "wa-chat__mic");
    return (
      <>
        <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": state.props.state } }} {...state.props} />
        {card}
      </>
    );
  }
  return (
    <>
      <MicButtonView {...state} />
      {card}
    </>
  );
}

/**
 * The built-in microphone, markup only: a round toggle with one name and `aria-pressed`, its level ring, the failure
 * bubble and the live region.
 */
export function MicButtonView({ props, name, pressed, busy, disabled, listening, press, meterRef, levelStyle }: MicButtonState) {
  const part = usePart();
  const root = part("mic", "wa-chat__mic-wrap");
  const button = part("micButton", "wa-chat__mic");
  const meter = part("micLevel", "wa-chat__mic-level", levelStyle);
  const status = part("micStatus", "wa-chat__mic-status");
  const tooltip = part("tooltip");
  return (
    <span {...root} className={cn("wa:relative wa:inline-flex wa:flex-none", root.className)} data-state={props.state}>
      <TooltipTrigger>
        <Button
          {...button}
          className={cn(VOICE_BUTTON, MIC_PRESSED, "wa:size-input-min", button.className)}
          variant="ghost"
          size="icon"
          data-state={props.state}
          aria-label={name}
          aria-pressed={pressed}
          aria-disabled={disabled || undefined}
          aria-busy={busy || undefined}
          onPress={press}
        >
          <Icon name="mic" />
          <span
            ref={meterRef}
            {...meter}
            className={cn(LEVEL_RING, "wa:ring-mic-level", listening && LEVEL_RING_ON, meter.className)}
            aria-hidden="true"
          />
        </Button>
        <Tooltip {...tooltip}>{props.hint}</Tooltip>
      </TooltipTrigger>
      {props.message && (
        <span {...status} className={cn(VOICE_STATUS, status.className)} role="alert">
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
 * model's name (the controls', unless `name` is given) and size, nothing fetched until the person agrees, Cancel back
 * to idle, Retry after a failure. Nothing while no card is offered.
 */
export function DictationCard({ dictation, name }: { dictation: DictationControls; name?: string }) {
  const { t } = useChatContext();
  const { card, bytes, start, cancel } = dictation.download;
  if (!card) return null;
  const model = name ?? dictation.name;
  return (
    <DownloadCard
      status={card}
      bytes={bytes}
      onDownload={start}
      onCancel={cancel}
      onDismiss={cancel}
      title={t("voice.download.offer", { model: model ?? t("voice.download.fallbackModel") })}
      privacy={t("voice.download.privacy")}
    />
  );
}

/**
 * The dictation model's download card.
 *
 * @deprecated `MicButton` shows its own card (`downloadCard`, on by default).
 */
export function DictationDownload(props: { dictation: DictationControls; name?: string }) {
  warnDeprecated({ api: "DictationDownload", use: "MicButton shows its own download card", anchor: "voice-download-cards" });
  return <DictationCard {...props} />;
}
