"use client";
/**
 * Dictation for a message box on shadcn/ui: a record button (microphone, then stop), the live level and the state in
 * words while listening, a discard button, the failure said in the page's language, and the transcriber's download
 * offer. Driven by the chat's `useDictation` over any `Transcriber` (`createLocalTranscriber`,
 * `createBrowserTranscriber`, `createCloudTranscriber` from `@webmcp-agents/voice`), so the chat's rules hold here too:
 * the microphone is asked for only in the press and released every way out (stop, Escape, the chat closing,
 * unmounting), nothing is downloaded without the person's click, and a language the transcriber lacks disables the
 * button with the reason. This block has no microphone code of its own.
 *
 * @example
 * const dictation = useDictation({ transcriber, language: t.locale, value, setValue, inputRef });
 * <AgentSpeechInput dictation={dictation} language={t.locale} t={t} />
 * <AgentVoiceDownload prepare={dictation.download} title={…} privacy={…} t={t} />
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/speech-input.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: `useScribe` (ElevenLabs' realtime transcription) became the
 * chat's `useDictation` and a `Transcriber`; the words go straight into the message box (the hook writes them at the
 * caret), so the preview shows the state rather than a second copy of the text; `framer-motion` became CSS
 * transitions with a reduced-motion path; the strings come from the chat's catalog.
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
  type MessageKey,
  micButtonProps,
  type Translate,
  type VoicePrepare,
} from "@webmcp-agents/chat";
import { cn } from "cn";
import { MicIcon, SquareIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { AgentLiveWaveform } from "@/components/web-agents/agent-live-waveform";

/** English, for a block given no translate function. */
const english = createTranslator();

/** Visually hidden, still read by assistive technology. */
const SR_ONLY = "sr-only";

/** The state in words while dictation runs, from the catalog; "" when idle. */
export function dictationStateKey(state: DictationControls["state"]): MessageKey | null {
  if (state === "preparing") return "voice.mic.preparing";
  if (state === "listening") return "voice.mic.started";
  if (state === "stopping") return "voice.mic.stopping";
  return null;
}

/**
 * The record button's press. Every press but one during "stopping" reaches the hook: a transcriber unavailable here
 * still gets the press, so the hook sets the reason and the block says it (the button is only `aria-disabled`), and a
 * press while "preparing" cancels the pending permission prompt or model load. Like the chat's own `MicButton`.
 */
export function pressMic(state: DictationControls["state"], toggle: () => void): void {
  if (state !== "stopping") toggle();
}

/** The speech input's props. */
export interface AgentSpeechInputProps {
  /** The chat's dictation (`useDictation(...)`): this block only shows and presses it. */
  dictation: DictationControls;
  /** The language dictation recognises (BCP 47), for the "doesn't support" sentence. Default: `t.locale`. */
  language?: string;
  /** The transcriber's or its selected model's name, for that sentence. Default: the catalog's fallback. */
  name?: string;
  /** The chat's translate function (`useAgentChat().t`). Default: English. */
  t?: Translate;
  /** Default "icon-sm". */
  size?: "icon-xs" | "icon-sm" | "icon";
  className?: string;
  /** Extra classes per part (`mic`, `micButton`, `micLevel`, `micStatus`), like the chat block's. */
  classNames?: Partial<Record<ChatPart, string>>;
}

export function AgentSpeechInput({
  dictation,
  language,
  name,
  t = english,
  size = "icon-sm",
  className,
  classNames = {},
}: AgentSpeechInputProps) {
  const props = micButtonProps(dictation, t, t.locale, language ?? t.locale, name);
  if (!dictation.available) return null;
  const { state } = props;
  const listening = state === "listening";
  const active = state !== "idle";
  const stateKey = dictationStateKey(state);
  const disabled = props.unavailable || state === "stopping";
  const fade = "transition-[opacity,transform,width] duration-200 ease-out motion-reduce:transition-none";

  return (
    <span
      data-wa-part="mic"
      data-state={state}
      className={cn(
        "relative inline-flex items-center overflow-hidden rounded-md transition-shadow duration-200 motion-reduce:transition-none",
        active && "bg-background shadow-[inset_0_0_0_1px_var(--color-input)] dark:bg-muted",
        className,
        classNames.mic,
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size={size}
        data-wa-part="micButton"
        data-state={state}
        aria-label={props.label}
        title={props.label}
        aria-pressed={listening || state === "stopping"}
        aria-disabled={disabled || undefined}
        aria-busy={state === "preparing" || state === "stopping" || undefined}
        className={cn("relative", fade, active && "scale-[0.85]", classNames.micButton)}
        onClick={() => pressMic(state, props.toggle)}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute size-4 rounded-full transition-[transform,background-color] duration-200 motion-reduce:transition-none",
            state === "preparing" ? "scale-90 animate-pulse bg-primary motion-reduce:animate-none" : "scale-[0.6] bg-transparent",
          )}
        />
        <SquareIcon
          aria-hidden="true"
          className={cn(
            "absolute size-4 fill-current text-destructive transition-[transform,opacity] duration-200 motion-reduce:transition-none",
            listening || state === "stopping" ? "scale-100 opacity-100" : "scale-[0.6] opacity-0",
          )}
        />
        <MicIcon
          aria-hidden="true"
          className={cn(
            "absolute size-4 transition-[transform,opacity] duration-200 motion-reduce:transition-none",
            state === "idle" ? "scale-100 opacity-100" : "scale-[0.6] opacity-0",
          )}
        />
      </Button>
      {active && (
        <span className={cn("flex items-center gap-1.5 pe-1 text-xs text-muted-foreground", fade)}>
          <span data-wa-part="micLevel" className={cn("w-12", classNames.micLevel)}>
            <AgentLiveWaveform
              active={listening}
              processing={state !== "listening"}
              level={props.level}
              height={16}
              barWidth={2}
              barGap={1}
              fadeEdges={false}
            />
          </span>
          {/* the state in words: the waveform is decorative */}
          {stateKey && <span className="whitespace-nowrap">{t(stateKey)}</span>}
          {listening && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t("voice.mic.discard")}
              title={t("voice.mic.discard")}
              onClick={dictation.discard}
            >
              <XIcon />
            </Button>
          )}
        </span>
      )}
      {props.message && (
        <span data-wa-part="micStatus" role="alert" className={cn("ms-1 text-xs text-destructive", classNames.micStatus)}>
          {props.message}
        </span>
      )}
      <span data-wa-part="announcer" role="status" aria-live="polite" className={SR_ONLY}>
        {props.announcement}
      </span>
    </span>
  );
}

/** The download card's props: a voice piece's consent flow and its words. */
export interface AgentVoiceDownloadProps {
  /** The flow (`dictation.download`, `voice.download`). Shows nothing while it has no card. */
  prepare: VoicePrepare;
  /** The offer's heading, worded for the page (e.g. `t("voice.download.offer", { model })`). */
  title: string;
  /** The privacy line, worded for the page. */
  privacy: string;
  /** Default: English. */
  t?: Translate;
  className?: string;
}

/**
 * A voice model's download, asked before anything is fetched (the person's click on Download), then progress with
 * Cancel, then "starting" once the files are in (the model loading into the GPU or WASM, which has nothing to count),
 * or Retry after a failure. Like the chat's own `DownloadCard`. Shared by the speech input and the conversation bar.
 */
export function AgentVoiceDownload({ prepare, title, privacy, t = english, className }: AgentVoiceDownloadProps) {
  const card = prepare.card;
  if (!card) return null;
  if (card.state === "needs-download") {
    return (
      <Item variant="outline" size="sm" data-wa-part="downloadCard" data-state={card.state} className={className}>
        <ItemContent>
          <ItemTitle>{title}</ItemTitle>
          <ItemDescription>
            {card.bytes ? t("download.size", { size: t.format.bytes(card.bytes) }) : t("download.sizeUnknown")}
            {` ${privacy}`}
            {card.note ? ` ${card.note}` : ""}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button size="sm" onClick={prepare.start}>
            {t("download.start")}
          </Button>
        </ItemActions>
      </Item>
    );
  }
  if (card.state === "error") {
    return (
      <Item variant="outline" size="sm" role="alert" data-wa-part="downloadCard" data-state="error" className={className}>
        <ItemContent>
          <ItemTitle>{t("download.failed")}</ItemTitle>
          <ItemDescription>{card.error}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button size="sm" variant="outline" onClick={prepare.start}>
            {t("download.retry")}
          </Button>
        </ItemActions>
      </Item>
    );
  }
  const progress = card.state === "downloading" ? card.progress : (card.progress ?? 0);
  const pct = Math.round(progress * 100);
  const percent = { percent: pct, formatted: t.format.percent(progress) };
  const fromDisk = card.state === "loading";
  // the files are in; starting the model (GPU or WASM) can take a while the first time, with nothing to count
  const starting = progress >= 1;
  return (
    <Item variant="outline" size="sm" data-wa-part="downloadCard" data-state={card.state} className={className}>
      <ItemContent>
        <ItemTitle>{starting ? t("download.starting") : fromDisk ? t("download.loadingTitle") : t("download.title")}</ItemTitle>
        <div
          role="progressbar"
          aria-label={fromDisk ? t("download.loadingLabel") : t("download.label")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={percent.formatted}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <span
            className="block h-full origin-left bg-primary transition-transform duration-200 motion-reduce:transition-none rtl:origin-right"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
        <ItemDescription>
          {starting
            ? fromDisk
              ? t("download.alreadyHere")
              : t("download.firstStart")
            : prepare.bytes
              ? t("download.progressBytes", {
                  ...percent,
                  done: t.format.bytes(prepare.bytes * progress),
                  total: t.format.bytes(prepare.bytes),
                })
              : t("download.progress", percent)}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="outline" onClick={prepare.cancel}>
          {t("download.cancel")}
        </Button>
      </ItemActions>
    </Item>
  );
}
