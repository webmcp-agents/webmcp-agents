"use client";
/**
 * Voice mode on shadcn/ui: one bar with the live level, the state in words (connecting, listening, thinking,
 * speaking, muted), mute, and the button that starts and ends the conversation; why the last one ended, with the same
 * button to start again; and the one download offer for every model the engine needs. Driven by the chat's
 * `useVoiceMode` over any `VoiceEngine` (`createCascadeVoice`, `createRealtimeVoice`, `createElevenLabsVoice` from
 * `@webmcp-agents/voice`), so the chat's rules hold: the microphone and audio are asked for only in the press, every
 * way out (the button, Escape in the chat, closing, unmounting) releases the microphone and stops playback, the
 * conversation stays in the thread, and nothing confirm-gated is confirmed by voice. This block has no microphone or
 * audio code of its own. Typing goes through the chat's own composer, so the upstream keyboard drawer is not ported.
 *
 * @example
 * const chat = useAgentChat({ … });
 * const voice = useVoiceMode({ engine, session: chat.session, language: chat.t.locale, translate: chat.t });
 * <AgentConversationBar voice={voice} t={chat.t} />
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/conversation-bar.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: `@elevenlabs/react`'s conversation hooks became the chat's
 * `useVoiceMode` and a `VoiceEngine`, the `getUserMedia` it made before starting is gone (the engine opens the
 * microphone in the press), the state is said in words and announced, and the strings come from the chat's catalog.
 *
 * MIT License
 *
 * Copyright (c) 2025 Eleven Labs Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 * permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 * WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import {
  type ChatPart,
  createTranslator,
  type DictationControls,
  type Translate,
  type VoiceModeControls,
  voiceControlProps,
} from "@webmcp-agents/chat";
import { cn } from "cn";
import { AudioLinesIcon, MicIcon, MicOffIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AgentLiveWaveform } from "@/components/web-agents/agent-live-waveform";
import { AgentVoiceDownload } from "@/components/web-agents/agent-speech-input";

/** English, for a block given no translate function. */
const english = createTranslator();

/**
 * One microphone at a time: voice mode's press that first stops a running dictation (its words stay in the box) and
 * whatever else plays (`stopOthers`, e.g. read-aloud's `stop`), in the same gesture, then starts or ends voice mode.
 * The chat block uses it; while voice mode runs, render no dictation control (`dictationAllowed`).
 */
export function exclusiveVoiceToggle(
  voice: Pick<VoiceModeControls, "state" | "toggle">,
  dictation?: Pick<DictationControls, "state" | "stop">,
  stopOthers?: () => void,
): () => void {
  return () => {
    if (voice.state === "idle") {
      if (dictation && dictation.state !== "idle") dictation.stop();
      stopOthers?.();
    }
    voice.toggle();
  };
}

/** Whether a dictation control may show: never while voice mode runs (one microphone at a time). */
export const dictationAllowed = (voice: Pick<VoiceModeControls, "state"> | undefined): boolean => !voice || voice.state === "idle";

/** The conversation bar's props. */
export interface AgentConversationBarProps {
  /** The chat's voice mode (`useVoiceMode(...)`): this block only shows and presses it. */
  voice: VoiceModeControls;
  /** The press to use in place of `voice.toggle` (the chat block passes `exclusiveVoiceToggle(...)`). */
  onToggle?: () => void;
  /** The chat's translate function (`useAgentChat().t`). Default: English. */
  t?: Translate;
  className?: string;
  waveformClassName?: string;
  /** Extra classes per part (`voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus`, `downloadCard`). */
  classNames?: Partial<Record<ChatPart, string>>;
}

export function AgentConversationBar({
  voice,
  onToggle,
  t = english,
  className,
  waveformClassName,
  classNames = {},
}: AgentConversationBarProps) {
  if (!voice.available) return null;
  const props = voiceControlProps(voice, t);
  const toggle = onToggle ?? props.toggle;
  const active = props.state !== "idle";
  const listening = props.state === "listening" && !props.muted;
  const models = voice.downloads
    .map((m) => (m.bytes ? t("voice.mode.download.item", { model: m.label, size: t.format.bytes(m.bytes) }) : m.label))
    .join(", ");

  return (
    <div
      data-wa-part="voice"
      data-state={props.state}
      data-muted={props.muted || undefined}
      className={cn("flex flex-col gap-2", className, classNames.voice)}
    >
      <AgentVoiceDownload
        prepare={voice.download}
        title={t("voice.mode.download.offer", { models: models || t("voice.mode.download.fallbackModels") })}
        privacy={t("voice.mode.download.privacy")}
        t={t}
        className={classNames.downloadCard}
      />
      <Card size="sm" className="m-0 gap-0 p-0 [--card-spacing:0]">
        <div className="flex items-center gap-2 p-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div
              data-wa-part="voiceLevel"
              className={cn(
                "relative h-8 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted/50 transition-opacity duration-300 motion-reduce:transition-none",
                !active && "opacity-50",
                waveformClassName,
                classNames.voiceLevel,
              )}
            >
              <AgentLiveWaveform
                active={listening}
                processing={props.state === "connecting" || props.state === "thinking" || props.state === "speaking"}
                level={props.level}
                barWidth={3}
                barGap={1}
                barRadius={4}
                sensitivity={1.8}
                height={32}
              />
            </div>
            {active && (
              <span
                data-wa-part="voiceState"
                data-state={props.state}
                className={cn("shrink-0 text-xs text-muted-foreground", classNames.voiceState)}
              >
                {props.stateLabel}
              </span>
            )}
          </div>
          {active && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-wa-part="voiceMute"
              aria-pressed={props.muted}
              aria-label={props.muteLabel}
              title={props.muteLabel}
              onClick={props.toggleMute}
              className={cn(props.muted && "bg-foreground/5", classNames.voiceMute)}
            >
              {props.muted ? <MicOffIcon /> : <MicIcon />}
            </Button>
          )}
          <Button
            type="button"
            variant={active ? "ghost" : "default"}
            size="icon"
            data-wa-part="voiceButton"
            data-state={props.state}
            aria-label={props.label}
            title={props.label}
            aria-pressed={active}
            aria-disabled={(!active && props.unavailable) || undefined}
            aria-busy={props.state === "connecting" || undefined}
            className={classNames.voiceButton}
            onClick={() => {
              if (active || !props.unavailable) toggle();
            }}
          >
            {active ? <XIcon /> : <AudioLinesIcon />}
          </Button>
        </div>
      </Card>
      {props.message && (
        <p data-wa-part="voiceStatus" role="alert" className={cn("text-xs text-destructive", classNames.voiceStatus)}>
          {props.message}
        </p>
      )}
      <span data-wa-part="announcer" role="status" aria-live="polite" className="sr-only">
        {props.announcement}
      </span>
    </div>
  );
}
