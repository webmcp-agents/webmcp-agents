"use client";
/**
 * A live input level as bars on a canvas: the microphone while the person speaks, a slow wave while the agent works.
 * It never opens a microphone itself: it polls a `level()` the chat's hooks already give (`useDictation().level`,
 * `useVoiceMode().level`, a `MicrophoneCapture`'s `level`), so the microphone stays the chat's, asked for in the
 * person's press and released every way out. Decorative: hidden from assistive technology (the control next to it says
 * the state in words). Under reduced motion nothing is polled or animated: a still row of bars shows the state.
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/live-waveform.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: the analyser and `getUserMedia` became a polled `level()`, and
 * the reduced-motion path is new.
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
import { prefersReducedMotion } from "@webmcp-agents/client/chat";
import { cn } from "cn";
import { type HTMLAttributes, useEffect, useRef } from "react";

/** The waveform's props. Every size is in CSS pixels. */
export interface AgentLiveWaveformProps extends HTMLAttributes<HTMLDivElement> {
  /** Poll `level` and draw it. Default false. */
  active?: boolean;
  /** The agent is working (thinking, transcribing): a slow wave that needs no input. Ignored while `active`. */
  processing?: boolean;
  /** The input level now, 0–1, polled once per frame while `active`: pass the chat hook's `level`. */
  level?: () => number;
  /** How the level is drawn: `static` (bars around the middle, the loudness now) or `scrolling` (history, right to left). Default "static". */
  mode?: "static" | "scrolling";
  /** Default 3. */
  barWidth?: number;
  /** Default 1. */
  barGap?: number;
  /** Default 1.5. */
  barRadius?: number;
  /** The shortest bar, so silence still shows a line. Default 4. */
  barHeight?: number;
  /** A CSS color. Default: the element's `color` (`text-*` classes set it). */
  barColor?: string;
  /** Fade the bars out at both ends. Default true. */
  fadeEdges?: boolean;
  /** Default 24. */
  fadeWidth?: number;
  /** The canvas height: a number (px) or any CSS length. Default 64. */
  height?: number | string;
  /** Multiplies the level before drawing (a quiet microphone reads low). Default 1. */
  sensitivity?: number;
  /** Bars of history kept in `scrolling` mode. Default 60. */
  historySize?: number;
  /** How often `scrolling` mode adds a bar, in ms. Default 30. */
  updateRate?: number;
}

/** One frame's bars, 0–1 each, drawn centred on the canvas. */
function draw(
  canvas: HTMLCanvasElement,
  bars: readonly number[],
  o: {
    barWidth: number;
    barGap: number;
    barRadius: number;
    barHeight: number;
    barColor?: string;
    fadeEdges: boolean;
    fadeWidth: number;
    alignEnd: boolean;
  },
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = o.barColor || getComputedStyle(canvas).color || "#000";
  const step = o.barWidth + o.barGap;
  const count = Math.floor(width / step);
  const offset = o.alignEnd ? Math.max(0, count - bars.length) : 0;
  for (let i = 0; i < Math.min(count, bars.length); i++) {
    const value = Math.max(0, Math.min(1, bars[o.alignEnd ? bars.length - Math.min(count, bars.length) + i : i] ?? 0));
    const h = Math.max(o.barHeight, value * height * 0.8);
    const x = (offset + i) * step;
    const y = (height - h) / 2;
    ctx.globalAlpha = 0.4 + value * 0.6;
    ctx.beginPath();
    if (o.barRadius > 0 && typeof ctx.roundRect === "function") ctx.roundRect(x, y, o.barWidth, h, o.barRadius);
    else ctx.rect(x, y, o.barWidth, h);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (o.fadeEdges && o.fadeWidth > 0 && width > 0) {
    const fade = Math.min(0.2, o.fadeWidth / width);
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(fade, "rgba(255,255,255,0)");
    gradient.addColorStop(1 - fade, "rgba(255,255,255,0)");
    gradient.addColorStop(1, "rgba(255,255,255,1)");
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
  }
}

/**
 * Bars for a level in `static` mode: louder in the middle, each bar drifting a little over time so speech looks alive
 * without per-band audio (the level is one number).
 */
export function staticBars(level: number, count: number, time: number): number[] {
  const half = count / 2;
  return Array.from({ length: count }, (_, i) => {
    const position = Math.abs(i - half) / Math.max(1, half);
    const shape = 1 - position * 0.6;
    const drift = 0.75 + 0.25 * Math.sin(time * 6 + i * 0.9);
    return Math.max(0, Math.min(1, level * shape * drift));
  });
}

/** Bars for the `processing` wave at `time` (seconds). */
export function processingBars(count: number, time: number): number[] {
  const half = count / 2;
  return Array.from({ length: count }, (_, i) => {
    const position = (i - half) / Math.max(1, half);
    const centre = 1 - Math.abs(position) * 0.4;
    const wave =
      Math.sin(time * 1.5 + position * 3) * 0.25 + Math.sin(time * 0.8 - position * 2) * 0.2 + Math.cos(time * 2 + position) * 0.15;
    return Math.max(0.05, Math.min(1, (0.2 + wave) * centre));
  });
}

export function AgentLiveWaveform({
  active = false,
  processing = false,
  level,
  mode = "static",
  barWidth = 3,
  barGap = 1,
  barRadius = 1.5,
  barHeight = 4,
  barColor,
  fadeEdges = true,
  fadeWidth = 24,
  height = 64,
  sensitivity = 1,
  historySize = 60,
  updateRate = 30,
  className,
  style,
  ...props
}: AgentLiveWaveformProps) {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bars = useRef<number[]>([]);
  const options = { barWidth, barGap, barRadius, barHeight, barColor, fadeEdges, fadeWidth, alignEnd: mode === "scrolling" };
  const latest = useRef(options);
  latest.current = options;

  // ---------- 1. the canvas follows its box (and the screen's pixel ratio) ----------
  useEffect(() => {
    const box = container.current;
    const el = canvas.current;
    if (!box || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = box.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(rect.width * dpr);
      el.height = Math.round(rect.height * dpr);
      el.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(el, bars.current, latest.current);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // ---------- 2. one frame loop while listening or working; a still frame under reduced motion ----------
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const count = (): number => Math.max(1, Math.floor(el.clientWidth / (barWidth + barGap)));
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      // the state, not the sound: a low even row while on, nothing while off
      bars.current = active || processing ? new Array(count()).fill(0.15) : [];
      draw(el, bars.current, latest.current);
      return;
    }
    if (!active && !processing) {
      // a short fade to the idle line, then stop
      let frame = 0;
      const fade = (): void => {
        bars.current = bars.current.map((v) => v * 0.85);
        if (bars.current.every((v) => v < 0.01)) bars.current = [];
        draw(el, bars.current, latest.current);
        if (bars.current.length) frame = requestAnimationFrame(fade);
      };
      frame = requestAnimationFrame(fade);
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    let last = 0;
    const start = performance.now();
    const tick = (now: number): void => {
      const time = (now - start) / 1000;
      if (active) {
        const value = Math.max(0, Math.min(1, (level?.() ?? 0) * sensitivity));
        if (mode === "scrolling") {
          if (now - last >= updateRate) {
            last = now;
            bars.current = [...bars.current, value].slice(-historySize);
          }
        } else bars.current = staticBars(value, count(), time);
      } else bars.current = processingBars(count(), time);
      draw(el, bars.current, latest.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, processing, level, mode, sensitivity, historySize, updateRate, barWidth, barGap]);

  return (
    <div
      ref={container}
      aria-hidden="true"
      data-state={active ? "active" : processing ? "processing" : "idle"}
      className={cn("relative w-full text-foreground", className)}
      style={{ height: typeof height === "number" ? `${height}px` : height, ...style }}
      {...props}
    >
      <canvas ref={canvas} className="block size-full" />
    </div>
  );
}
