"use client";
/**
 * A button with a live level inside it: idle with an optional shortcut hint, preparing and processing with a slow wave,
 * recording with the waveform, then a check or a cross for a moment. Pressable in every state but processing (then
 * `aria-disabled`, never native `disabled`, so the focus stays), so a press while preparing cancels. It records nothing itself: give it a `state` and a `level`
 * from the chat's hooks (`voiceButtonState(useDictation())`, `dictation.level`), and call the hook's `toggle` from
 * `onPress`, so the microphone is opened in the person's press and released by the chat. Keyboard: a real `<button>`
 * (Enter, Space); `aria-pressed` while recording; its name is the `label` you pass, or your `aria-label` for an icon
 * button.
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/voice-button.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: the fixed "Voice Button" name became yours, `aria-pressed` was
 * added, the waveform takes the chat's `level`, and the fades stop under reduced motion.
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
import type { DictationControls } from "@webmcp-agents/client/chat";
import { cn } from "cn";
import { CheckIcon, XIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AgentLiveWaveform } from "@/components/web-agents/agent-live-waveform";

/**
 * What the button shows. `preparing`: waiting on the microphone prompt or a model load, still pressable (the press
 * cancels it). `processing`: finishing the words, the one state a press is ignored (`aria-disabled`).
 */
export type VoiceButtonState = "idle" | "preparing" | "recording" | "processing" | "success" | "error";

/** The button's state for a dictation (`useDictation()`): preparing, listening records, stopping processes. */
export function voiceButtonState(dictation: Pick<DictationControls, "state" | "error">): VoiceButtonState {
  if (dictation.state === "listening") return "recording";
  if (dictation.state === "preparing") return "preparing";
  if (dictation.state === "stopping") return "processing";
  return dictation.error ? "error" : "idle";
}

/**
 * Whether a press reaches `onPress`: every state but `processing`, like the chat's own `MicButton` (a press while
 * preparing cancels; an error's press tries again so the reason can be said).
 */
export function voiceButtonPressable(state: VoiceButtonState): boolean {
  return state !== "processing";
}

/** The button's props: a shadcn `Button`'s, plus the voice parts. */
export interface AgentVoiceButtonProps extends Omit<ComponentProps<typeof Button>, "children" | "size"> {
  /** Default "idle". */
  state?: VoiceButtonState;
  /** The press: call the hook's `toggle` here (the microphone is asked for in this gesture). */
  onPress?: () => void;
  /** The text before the waveform, which is also the button's name. Not shown on an icon button. */
  label?: ReactNode;
  /** Shown in the waveform box while idle, e.g. a shortcut (`<kbd>⌥Space</kbd>`). */
  trailing?: ReactNode;
  /** The icon of an icon button while idle. */
  icon?: ReactNode;
  /** The input level, 0–1, polled while recording (`dictation.level`). */
  level?: () => number;
  /** Default "default". */
  size?: "default" | "sm" | "lg" | "icon";
  /** Extra classes for the waveform box. */
  waveformClassName?: string;
  /** How long a check or a cross shows after `success` / `error`, in ms. Default 1500. */
  feedbackDuration?: number;
}

export function AgentVoiceButton({
  state = "idle",
  onPress,
  label,
  trailing,
  icon,
  level,
  variant = "outline",
  size = "default",
  className,
  waveformClassName,
  feedbackDuration = 1500,
  disabled,
  onClick,
  ...props
}: AgentVoiceButtonProps) {
  const [feedback, setFeedback] = useState(false);
  useEffect(() => {
    if (state !== "success" && state !== "error") {
      setFeedback(false);
      return;
    }
    setFeedback(true);
    const timer = setTimeout(() => setFeedback(false), feedbackDuration);
    return () => clearTimeout(timer);
  }, [state, feedbackDuration]);

  const recording = state === "recording";
  const processing = state === "processing";
  const busy = processing || state === "preparing";
  const showWave = recording || busy || feedback;
  const showTrailing = !showWave && !!trailing;
  const icon_ = size === "icon";
  const fade = "animate-in fade-in duration-300 motion-reduce:animate-none";

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      // never native `disabled` for a state: it would end a press on preparing (no cancel) and drop the keyboard focus
      disabled={disabled}
      aria-disabled={processing || undefined}
      aria-pressed={recording}
      aria-busy={busy || undefined}
      data-state={state}
      onClick={(e) => {
        if (!voiceButtonPressable(state)) return;
        onClick?.(e);
        onPress?.();
      }}
      className={cn("gap-2 transition-colors duration-200 motion-reduce:transition-none", icon_ && "relative", className)}
      {...props}
    >
      {!icon_ && label && <span className="inline-flex shrink-0 items-center justify-start">{label}</span>}
      <span
        className={cn(
          "relative box-content flex shrink-0 items-center justify-center overflow-hidden transition-colors duration-300 motion-reduce:transition-none",
          icon_ ? "absolute inset-0 rounded-sm border-0" : "h-5 w-24 rounded-sm border",
          recording ? "bg-primary/10 dark:bg-primary/5" : icon_ ? "border-0 bg-muted/50" : "border-border bg-muted/50",
          waveformClassName,
        )}
      >
        {showWave && (
          <AgentLiveWaveform
            active={recording}
            processing={busy || state === "success"}
            level={level}
            barWidth={2}
            barGap={1}
            barRadius={4}
            fadeEdges={false}
            sensitivity={1.8}
            height={20}
            className={cn("absolute inset-0 h-full w-full", fade)}
          />
        )}
        {showTrailing && (
          <span className={cn("absolute inset-0 flex items-center justify-center", fade)}>
            {typeof trailing === "string" ? (
              <span className="px-1.5 font-mono text-[10px] font-medium text-muted-foreground select-none">{trailing}</span>
            ) : (
              trailing
            )}
          </span>
        )}
        {!showWave && !showTrailing && icon && icon_ && (
          <span className={cn("absolute inset-0 flex items-center justify-center", fade)}>{icon}</span>
        )}
        {state === "success" && feedback && (
          <span className={cn("absolute inset-0 flex items-center justify-center bg-background/80 text-primary", fade)}>
            <CheckIcon className="size-3.5" />
          </span>
        )}
        {state === "error" && feedback && (
          <span className={cn("absolute inset-0 flex items-center justify-center bg-background/80 text-destructive", fade)}>
            <XIcon className="size-3.5" />
          </span>
        )}
      </span>
    </Button>
  );
}
