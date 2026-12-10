"use client";
/**
 * Recorded audio as bars: `Waveform` draws levels you already have (0–1 each), `StaticWaveform` a stable decorative
 * shape from a seed, `AudioScrubber` a waveform you seek in by pointer or keyboard (a slider: arrows, Page Up/Down, Home,
 * End, mirrored in a right-to-left page). Nothing here records or plays: pass the levels and the time from your own
 * player. A live microphone level is the agent-live-waveform block's.
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/waveform.tsx` at
 * commit e104e48c52abe19479b613ee1e6009daa8384847: `Waveform`, `StaticWaveform` and `AudioScrubber` (keyboard, touch
 * and right-to-left added; its random fallback data replaced by the seeded shape). The microphone variants
 * (`MicrophoneWaveform`, `LiveMicrophoneWaveform`, `RecordingWaveform`) and `ScrollingWaveform` are not ported: each
 * opened its own microphone, which in web-agents is the chat's alone.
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
import { cn } from "cn";
import { type HTMLAttributes, type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";

/** A waveform's props. Every size is in CSS pixels. */
export interface WaveformProps extends HTMLAttributes<HTMLDivElement> {
  /** The levels, 0–1 each, resampled to the bars that fit. */
  data?: readonly number[];
  /** Default 4. */
  barWidth?: number;
  /** The shortest bar. Default 4. */
  barHeight?: number;
  /** Default 2. */
  barGap?: number;
  /** Default 2. */
  barRadius?: number;
  /** A CSS color. Default: the element's `color`. */
  barColor?: string;
  /** Fade the bars out at both ends. Default true. */
  fadeEdges?: boolean;
  /** Default 24. */
  fadeWidth?: number;
  /** A number (px) or any CSS length. Default 128. */
  height?: number | string;
}

/** Levels drawn as bars, centred, redrawn when the box changes size. Decorative (`aria-hidden`). */
export function Waveform({
  data = [],
  barWidth = 4,
  barHeight = 4,
  barGap = 2,
  barRadius = 2,
  barColor,
  fadeEdges = true,
  fadeWidth = 24,
  height = 128,
  className,
  style,
  ...props
}: WaveformProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = box.current;
    const el = canvas.current;
    if (!container || !el) return;
    const render = (): void => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(rect.width * dpr);
      el.height = Math.round(rect.height * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.fillStyle = barColor || getComputedStyle(el).color || "#000";
      const count = Math.floor(rect.width / (barWidth + barGap));
      for (let i = 0; i < count; i++) {
        const value = Math.max(0, Math.min(1, data[Math.floor((i / count) * data.length)] ?? 0));
        const h = Math.max(barHeight, value * rect.height * 0.8);
        const x = i * (barWidth + barGap);
        ctx.globalAlpha = 0.3 + value * 0.7;
        ctx.beginPath();
        if (barRadius > 0 && typeof ctx.roundRect === "function") ctx.roundRect(x, (rect.height - h) / 2, barWidth, h, barRadius);
        else ctx.rect(x, (rect.height - h) / 2, barWidth, h);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (fadeEdges && fadeWidth > 0 && rect.width > 0) {
        const fade = Math.min(0.2, fadeWidth / rect.width);
        const gradient = ctx.createLinearGradient(0, 0, rect.width, 0);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(fade, "rgba(255,255,255,0)");
        gradient.addColorStop(1 - fade, "rgba(255,255,255,0)");
        gradient.addColorStop(1, "rgba(255,255,255,1)");
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, rect.width, rect.height);
        ctx.globalCompositeOperation = "source-over";
      }
    };
    render();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(render);
    observer.observe(container);
    return () => observer.disconnect();
  }, [data, barWidth, barHeight, barGap, barRadius, barColor, fadeEdges, fadeWidth]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      className={cn("relative w-full text-foreground", className)}
      style={{ height: typeof height === "number" ? `${height}px` : height, ...style }}
      {...props}
    >
      <canvas ref={canvas} className="block size-full" />
    </div>
  );
}

/** A stable pseudo-random shape: the same `seed` draws the same bars on the server and in the browser. */
export function seededLevels(bars: number, seed: number): number[] {
  const random = (n: number): number => {
    const x = Math.sin(n) * 10000;
    return x - Math.floor(x);
  };
  return Array.from({ length: bars }, (_, i) => 0.2 + random(seed + i) * 0.6);
}

/** A static, decorative waveform. */
export interface StaticWaveformProps extends Omit<WaveformProps, "data"> {
  /** How many levels. Default 40. */
  bars?: number;
  /** Default 42. */
  seed?: number;
}

export function StaticWaveform({ bars = 40, seed = 42, ...props }: StaticWaveformProps) {
  const data = useMemo(() => seededLevels(bars, seed), [bars, seed]);
  return <Waveform data={data} {...props} />;
}

/** A seekable waveform. Its accessible name is yours to give (`aria-label`), in the page's language. */
export interface AudioScrubberProps extends Omit<WaveformProps, "onChange"> {
  /** The slider's accessible name, e.g. "Seek in the reply". */
  "aria-label": string;
  /** Where playback is, in seconds. Default 0. */
  currentTime?: number;
  /** The audio's length, in seconds. Default 100. */
  duration?: number;
  /** The person moved the position (pointer or keyboard), in seconds. */
  onSeek?: (time: number) => void;
  /** The position in words for assistive technology ("1:05 of 3:20"). Default: the seconds as a number. */
  valueText?: (time: number, duration: number) => string;
  /** Show the round handle. Default true. */
  showHandle?: boolean;
  /** Seconds an arrow key moves. Default 5. */
  step?: number;
}

/** The new time for a key, or undefined for a key the slider ignores. Arrows follow the reading direction. */
export function scrubKey(key: string, time: number, duration: number, step: number, rtl: boolean): number | undefined {
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const back = rtl ? "ArrowRight" : "ArrowLeft";
  const next =
    key === forward || key === "ArrowUp"
      ? time + step
      : key === back || key === "ArrowDown"
        ? time - step
        : key === "PageUp"
          ? time + duration / 10
          : key === "PageDown"
            ? time - duration / 10
            : key === "Home"
              ? 0
              : key === "End"
                ? duration
                : undefined;
  return next === undefined ? undefined : Math.max(0, Math.min(duration, next));
}

export function AudioScrubber({
  data,
  currentTime = 0,
  duration = 100,
  onSeek,
  valueText,
  showHandle = true,
  step = 5,
  barWidth = 3,
  barHeight,
  barGap = 1,
  barRadius = 1,
  barColor,
  height = 128,
  className,
  style,
  ...props
}: AudioScrubberProps) {
  const box = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const levels = useMemo(() => (data?.length ? data : seededLevels(100, 7)), [data]);

  useEffect(() => {
    if (!dragging && duration > 0) setProgress(Math.max(0, Math.min(1, currentTime / duration)));
  }, [currentTime, duration, dragging]);

  const rtl = (): boolean => !!box.current && getComputedStyle(box.current).direction === "rtl";
  const seek = (time: number): void => {
    setProgress(duration > 0 ? time / duration : 0);
    onSeek?.(time);
  };
  const scrubTo = (clientX: number): void => {
    const el = box.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const ratio = rect.width ? x / rect.width : 0;
    seek((rtl() ? 1 - ratio : ratio) * duration);
  };

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    scrubTo(e.clientX);
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const next = scrubKey(e.key, progress * duration, duration, step, rtl());
    if (next === undefined) return;
    e.preventDefault();
    seek(next);
  }

  const position = progress * duration;
  const edge = `${progress * 100}%`;
  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={Math.round(position * 10) / 10}
      aria-valuetext={valueText?.(position, duration)}
      className={cn(
        "relative cursor-pointer touch-none rounded-md select-none outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
      style={{ height: typeof height === "number" ? `${height}px` : height, ...style }}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => dragging && scrubTo(e.clientX)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={onKeyDown}
      {...props}
    >
      <Waveform
        data={levels}
        barColor={barColor}
        barGap={barGap}
        barRadius={barRadius}
        barWidth={barWidth}
        barHeight={barHeight}
        fadeEdges={false}
        height="100%"
      />
      <div className="pointer-events-none absolute inset-y-0 start-0 bg-primary/20" style={{ width: edge }} />
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary" style={{ insetInlineStart: edge }} />
      {showHandle && (
        <div
          className="pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow-lg ltr:-translate-x-1/2 rtl:translate-x-1/2"
          style={{ insetInlineStart: edge }}
        />
      )}
    </div>
  );
}
