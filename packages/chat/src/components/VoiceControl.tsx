/**
 * The voice-mode control (D38, R-VOICE-1, R-VOICE-2): one button that starts the session; while it runs, an orb whose
 * wave follows the person's voice as they talk and the agent's as it speaks (none under reduced motion), the state in
 * words, mute and End at the row's end; each change said once to assistive technology, and why the last session ended
 * with the same button to start again. `components.VoiceControl` replaces it. Markup only: the logic is
 * `hooks/use-voice-control.ts` (design D7).
 */
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import { warnDeprecated } from "../dev";
import { useVoiceControl, type VoiceControlState } from "../hooks/use-voice-control";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import type { VoiceModeControls } from "../voice/voice-mode/use-voice-mode";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";
import { MUTE_PRESSED, VOICE_BUTTON, VOICE_STATUS } from "./voice-looks";

export type { VoiceControlProps } from "../hooks/use-voice-control";
export { voiceControlProps } from "../hooks/use-voice-control";

/** Props of `VoiceControl`. */
export interface VoiceControlComponentProps {
  /** The voice-mode controls (`useVoiceMode`): the state, the language and the models come from them. */
  voice: VoiceModeControls;
  /**
   * Show the download card (every model the engine would fetch, each with its size) when a press offers it, right
   * after the control. `false` when the card is placed elsewhere (`<AgentChat>` shows it above the message box).
   * Default true.
   */
  downloadCard?: boolean;
}

/**
 * The voice control's slot (design D8): calls `useVoiceControl` once, then renders the app's
 * `components.VoiceControl` with its props, else the built-in `VoiceControlView`; then its download card, when a press
 * offered one.
 */
export function VoiceControl({ voice, downloadCard = true }: VoiceControlComponentProps) {
  const ctx = useChatContext();
  const state = useVoiceControl({ voice });
  const Custom = ctx.components.VoiceControl;
  const card = downloadCard ? <VoiceModeCard voice={voice} /> : null;
  if (Custom) {
    const slot = slotProps(ctx, "voice", "wa-chat__voice");
    return (
      <>
        <Custom {...slot} partProps={{ ...slot.partProps, ...{ "data-state": state.props.state } }} {...state.props} />
        {card}
      </>
    );
  }
  return (
    <>
      <VoiceControlView {...state} />
      {card}
    </>
  );
}

/**
 * The built-in voice control, markup only. Idle: the Start button (filled like Send while it takes Send's place) and
 * why the last session ended. Running: the orb, the state in words, mute (one name, `aria-pressed`) and End (a plain
 * button, never pressed: UX review V2).
 */
export function VoiceControlView({ props, active, measured, muteName, stateId, bars, rootRef, meterRef, focusProps }: VoiceControlState) {
  const part = usePart();
  const root = part("voice", "wa-chat__voice");
  const tooltip = part("tooltip");
  const announcer = (
    <span {...part("announcer")} role="status" aria-live="polite" style={SR_ONLY}>
      {props.announcement}
    </span>
  );

  if (active) {
    const orb = part("voiceLevel", "wa-chat__voice-orb");
    const stateText = part("voiceState", "wa-chat__voice-state");
    const mute = part("voiceMute", "wa-chat__voice-mute");
    const end = part("voiceButton", "wa-chat__voice-end");
    return (
      <span
        ref={rootRef}
        {...root}
        className={cn("wa:group/voice wa:relative wa:flex wa:min-w-0 wa:flex-1 wa:items-center wa:gap-sm", root.className)}
        data-state={props.state}
        data-muted={props.muted || undefined}
        data-active=""
        {...focusProps}
      >
        <span
          ref={meterRef}
          {...orb}
          className={cn(
            "wa:flex wa:size-input-min wa:flex-none wa:items-center wa:justify-center wa:gap-wave-bar wa:rounded-pill wa:bg-voice-active wa:text-primary-foreground wa:transition-colors wa:ease-linear wa:data-[state=speaking]:bg-voice-speaking wa:data-[state=connecting]:bg-voice-active/55 wa:data-[state=thinking]:bg-voice-active/55 wa:group-data-muted/voice:bg-voice-active/55",
            orb.className,
          )}
          data-state={props.state}
          data-level={measured ? "" : undefined}
          aria-hidden="true"
        >
          {bars.map((bar) => {
            const wave = part("voiceWave", "wa-chat__voice-wave", bar.style);
            return (
              <span
                key={bar.index}
                {...wave}
                className={cn(
                  "wa:h-1/2 wa:w-wave-bar wa:rounded-pill wa:bg-current wa:motion-reduce:animate-none wa:motion-reduce:scale-y-(--wa-chat-wave-still) wa:motion-reduce:transition-none",
                  props.muted
                    ? "wa:scale-y-20"
                    : measured
                      ? "wa:scale-y-(--wa-chat-wave-scale) wa:transition-transform wa:ease-linear"
                      : "wa:animate-(--wa-chat-wave-animation)",
                  wave.className,
                )}
              />
            );
          })}
        </span>
        <span
          id={stateId}
          {...stateText}
          className={cn("wa:min-w-0 wa:flex-1 wa:truncate wa:text-small wa:text-muted-foreground", stateText.className)}
          data-state={props.state}
        >
          {props.stateLabel}
        </span>
        <TooltipTrigger>
          <Button
            {...mute}
            className={cn(VOICE_BUTTON, MUTE_PRESSED, "wa:size-input-min wa:text-foreground", mute.className)}
            variant="secondary"
            size="icon"
            aria-label={muteName}
            aria-pressed={props.muted}
            aria-describedby={stateId}
            onPress={props.toggleMute}
          >
            <Icon name={props.muted ? "micOff" : "mic"} />
          </Button>
          <Tooltip {...tooltip}>{props.muteLabel}</Tooltip>
        </TooltipTrigger>
        <Button
          {...end}
          className={cn(
            "wa:h-input-min wa:gap-xs wa:rounded-pill wa:bg-voice-end wa:ps-lg wa:pe-xl wa:text-small wa:font-semibold wa:text-voice-end-foreground wa:data-hovered:bg-voice-end/85 wa:data-pressed:bg-voice-end/75 wa:pointer-coarse:h-11 wa:aria-busy:animate-pulse wa:motion-reduce:animate-none",
            end.className,
          )}
          variant="destructive"
          data-state={props.state}
          aria-label={props.label}
          aria-describedby={stateId}
          aria-busy={props.state === "connecting" || undefined}
          onPress={props.end}
        >
          <Icon name="hangUp" />
          <span>{props.endLabel}</span>
        </Button>
        {announcer}
      </span>
    );
  }

  const start = part("voiceButton", "wa-chat__voice-button");
  const level = part("voiceLevel", "wa-chat__voice-level");
  const status = part("voiceStatus", "wa-chat__voice-status");
  return (
    <span
      ref={rootRef}
      {...root}
      className={cn("wa:relative wa:inline-flex wa:flex-none wa:items-center wa:gap-xs", root.className)}
      data-state={props.state}
      data-muted={props.muted || undefined}
      {...focusProps}
    >
      <TooltipTrigger>
        <Button
          {...start}
          className={cn(
            VOICE_BUTTON,
            "wa:size-input-min wa:[[data-voice-primary]_&]:bg-primary wa:[[data-voice-primary]_&]:text-primary-foreground wa:[[data-voice-primary]_&]:data-hovered:bg-primary-hover wa:[[data-voice-primary]_&]:data-pressed:bg-primary-pressed",
            start.className,
          )}
          variant="ghost"
          size="icon"
          data-state={props.state}
          aria-label={props.label}
          aria-disabled={props.unavailable || undefined}
          onPress={props.toggle}
        >
          <Icon name="voice" />
          <span {...level} aria-hidden="true" />
        </Button>
        <Tooltip {...tooltip}>{props.hint}</Tooltip>
      </TooltipTrigger>
      {props.message && (
        <span {...status} className={cn(VOICE_STATUS, status.className)} role="alert">
          {props.message}
        </span>
      )}
      {announcer}
    </span>
  );
}

/**
 * Voice mode's download offer (R-VOICE-12): one card for every model the engine would fetch, each named with its size,
 * nothing fetched until the person agrees, Cancel back to idle, Retry after a failure. Starting needs one more press
 * once the models are here (the microphone and the audio are asked for in a press).
 */
export function VoiceModeCard({ voice }: { voice: VoiceModeControls }) {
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
      onDismiss={cancel}
      title={t("voice.mode.download.offer", { models: models || t("voice.mode.download.fallbackModels") })}
      privacy={t("voice.mode.download.privacy")}
    />
  );
}

/**
 * Voice mode's download card.
 *
 * @deprecated `VoiceControl` shows its own card (`downloadCard`, on by default).
 */
export function VoiceModeDownload(props: { voice: VoiceModeControls }) {
  warnDeprecated({ api: "VoiceModeDownload", use: "VoiceControl shows its own download card", anchor: "voice-download-cards" });
  return <VoiceModeCard {...props} />;
}
