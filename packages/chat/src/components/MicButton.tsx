/**
 * The composer's microphone (D38, R-STT-10): idle, preparing, listening, stopping; pressed while it listens; a level
 * meter that moves with the voice (none under reduced motion); "listening" and "stopped" said once each to assistive
 * technology; failures in the page's language with the button left usable. `components.MicButton` replaces it.
 * Markup only: the logic is `hooks/use-mic-button.ts` (design D7).
 */
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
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

/**
 * The microphone's slot (design D8): calls `useMicButton` once, then renders the app's `components.MicButton` with its
 * props, else the built-in `MicButtonView`.
 */
export function MicButton({ dictation, language, name }: { dictation: DictationControls; language: string; name?: string }) {
  const ctx = useChatContext();
  const state = useMicButton({ dictation, language, name });
  const Custom = ctx.components.MicButton;
  if (Custom) {
    const slot = slotProps(ctx, "micButton", "wa-chat__mic");
    return <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": state.props.state } }} {...state.props} />;
  }
  return <MicButtonView {...state} />;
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
        <Tooltip {...tooltip}>{props.label}</Tooltip>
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
      onDismiss={cancel}
      title={t("voice.download.offer", { model: name ?? t("voice.download.fallbackModel") })}
      privacy={t("voice.download.privacy")}
    />
  );
}
