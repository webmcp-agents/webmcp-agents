"use client";
/**
 * Which microphone the chat listens to: a menu of the audio inputs (the system default first), an optional mute, and a
 * level preview while the menu is open. It only lists devices (`enumerateDevices`), never opens one: the chosen id goes
 * to the chat (`useDictation({ deviceId })`, `useVoiceMode({ deviceId })`), which asks for the microphone in the
 * person's press. Before the page has ever had microphone access the browser hides the names, so inputs read
 * "Microphone 1", "Microphone 2" until the first dictation; the list refreshes when the menu opens and when a device is
 * plugged in or out. Keyboard: the menu's own (arrows, Enter, Escape); every string comes from the chat's catalog.
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/mic-selector.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: Radix's `asChild` became Base UI's `render`, the list is a radio
 * group, the strings come from the chat's catalog, and the `getUserMedia` it made to read device names is gone (the
 * microphone is the chat's, asked for only in a press). The preview takes the chat's `level`.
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
import { createTranslator, type Translate } from "@webmcp-agents/client/chat";
import { cn } from "cn";
import { ChevronsUpDownIcon, MicIcon, MicOffIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentLiveWaveform } from "@/components/web-agents/agent-live-waveform";

/** English, for a selector given no translate function. */
const english = createTranslator();

/** One audio input. `label` is empty until the page has had microphone access once. */
export interface AudioInput {
  deviceId: string;
  label: string;
  groupId: string;
}

/** The ids the browser lists for "whatever the system picks": shown once, as the default entry. */
const ALIASES = new Set(["", "default", "communications"]);

/** The audio inputs from a device list, without the default aliases, names cleaned of "(1234:abcd)" suffixes. */
export function audioInputs(devices: readonly Pick<MediaDeviceInfo, "deviceId" | "kind" | "label" | "groupId">[]): AudioInput[] {
  return devices
    .filter((d) => d.kind === "audioinput" && !ALIASES.has(d.deviceId))
    .map((d) => ({ deviceId: d.deviceId, label: d.label.replace(/\s*\([^)]*\)/g, "").trim(), groupId: d.groupId }));
}

/**
 * The page's audio inputs, kept current. Lists only (no `getUserMedia`): names appear once the chat has opened the
 * microphone. `error` is a catalog code when the browser refused to list them.
 */
export function useAudioInputs(): { inputs: AudioInput[]; error: "microphone_failed" | null; refresh(): void } {
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  const [error, setError] = useState<"microphone_failed" | null>(null);
  const refresh = useCallback(() => {
    const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    media
      .enumerateDevices()
      .then((list) => {
        setInputs(audioInputs(list));
        setError(null);
      })
      .catch(() => setError("microphone_failed"));
  }, []);
  useEffect(() => {
    refresh();
    const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    media?.addEventListener?.("devicechange", refresh);
    return () => media?.removeEventListener?.("devicechange", refresh);
  }, [refresh]);
  return { inputs, error, refresh };
}

/** The selector's props. */
export interface AgentMicSelectorProps {
  /** The chosen input's id; `""` (the default) lets the system pick. */
  value?: string;
  /** The person chose an input: hand it to the chat's hook as `deviceId`. */
  onValueChange?: (deviceId: string) => void;
  /** Whether the microphone is muted (voice mode's `muted`). With `onMutedChange`, the menu offers mute. */
  muted?: boolean;
  /** Mute or unmute (voice mode's `mute`). Absent: no mute entry. */
  onMutedChange?: (muted: boolean) => void;
  /** The level of the microphone the chat has open, for the preview (`dictation.level`, `voice.level`). Absent: no preview. */
  level?: () => number;
  disabled?: boolean;
  className?: string;
  /** The chat's translate function (`useAgentChat().t`), for the page's language. Default: English. */
  t?: Translate;
}

export function AgentMicSelector({
  value = "",
  onValueChange,
  muted = false,
  onMutedChange,
  level,
  disabled,
  className,
  t = english,
}: AgentMicSelectorProps) {
  const { inputs, error, refresh } = useAudioInputs();
  const [open, setOpen] = useState(false);
  const name = (input: AudioInput, i: number): string => input.label || t("voice.device.unnamed", { number: i + 1 });
  const index = inputs.findIndex((d) => d.deviceId === value);
  const current = index >= 0 ? name(inputs[index]!, index) : t("voice.device.default");
  const Icon = muted ? MicOffIcon : MicIcon;

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) refresh();
      }}
    >
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("voice.device.label", { device: current })}
            className={cn("flex w-40 min-w-0 shrink items-center gap-1.5 sm:w-48", className)}
          />
        }
      >
        <Icon className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-start text-xs sm:text-sm">{current}</span>
        <ChevronsUpDownIcon className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("voice.device.menu")}</DropdownMenuLabel>
          {error ? (
            <p role="alert" className="px-1.5 py-1 text-sm text-destructive">
              {t(`errors.${error}`)}
            </p>
          ) : (
            <DropdownMenuRadioGroup value={value} onValueChange={(id: string) => onValueChange?.(id)}>
              <DropdownMenuRadioItem value="" closeOnClick>
                {t("voice.device.default")}
              </DropdownMenuRadioItem>
              {inputs.map((input, i) => (
                <DropdownMenuRadioItem key={input.deviceId} value={input.deviceId} closeOnClick>
                  <span className="truncate">{name(input, i)}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          )}
        </DropdownMenuGroup>
        {(onMutedChange || level) && (
          <>
            <DropdownMenuSeparator />
            <div className="flex items-center gap-2 p-1">
              {onMutedChange && (
                <DropdownMenuCheckboxItem className="flex-1" checked={muted} onCheckedChange={(next: boolean) => onMutedChange(next)}>
                  {t("voice.mode.mute")}
                </DropdownMenuCheckboxItem>
              )}
              {level && (
                <div className="ms-auto w-16 overflow-hidden rounded-md bg-accent p-1.5">
                  <AgentLiveWaveform active={open && !muted} level={level} height={15} barWidth={3} barGap={1} />
                </div>
              )}
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
