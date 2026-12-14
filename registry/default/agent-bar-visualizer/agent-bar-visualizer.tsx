"use client";
/**
 * Voice mode's state as a row of bars: a sweep while connecting, a slow blink in the middle while listening, a quick
 * one while thinking, every bar lit and moving while speaking. Driven by `useVoiceMode()` (its `state` and `level`), so
 * it opens no microphone and plays nothing itself. Only listening follows the level: `level()` is the person's input
 * and reads 0 while the agent speaks, so speaking is a fixed wave of bars (Web Animations on `transform`, no frame loop). Decorative: hidden from assistive technology (the
 * voice control says the state in words). Under reduced motion it shows the state with still bars.
 *
 * Ported from ElevenLabs UI (https://github.com/elevenlabs/ui), `apps/www/registry/elevenlabs-ui/ui/bar-visualizer.tsx`
 * at commit e104e48c52abe19479b613ee1e6009daa8384847: the multiband analyser of a `MediaStream` became the chat's
 * polled `level()` while listening, the agent's speech a level-free wave (the contract has no output level), bar
 * heights are transforms (no React render per frame), and the reduced-motion path is new.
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
import { prefersReducedMotion, type VoiceModeState } from "@webmcp-agents/client/chat";
import { cn } from "cn";
import { type HTMLAttributes, useEffect, useMemo, useRef, useState } from "react";

/** Voice mode's states (`useVoiceMode().state`), plus `initializing` for a page that shows the bars before a session. */
export type AgentBarState = VoiceModeState | "initializing";

/** The bars' props. */
export interface AgentBarVisualizerProps extends HTMLAttributes<HTMLDivElement> {
  /** Where voice mode is. Default "idle". */
  state?: AgentBarState;
  /** The input level now, 0–1 (`useVoiceMode().level`): moves the bars while listening, and only then. */
  level?: () => number;
  /** Default 15. */
  barCount?: number;
  /** The lowest bar, in % of the height. Default 20. */
  minHeight?: number;
  /** The tallest bar, in % of the height. Default 100. */
  maxHeight?: number;
  /** Bars grow from the middle instead of the bottom. Default false. */
  centerAlign?: boolean;
}

/** Which bars light up, frame by frame, in each state. */
export function barSequence(state: AgentBarState, columns: number): number[][] {
  if (state === "thinking" || state === "listening") return [[Math.floor(columns / 2)], [-1]];
  if (state === "connecting" || state === "initializing") return Array.from({ length: columns }, (_, x) => [x, columns - 1 - x]);
  if (state === "speaking") return [Array.from({ length: columns }, (_, i) => i)];
  return [[]];
}

/** How long each frame of the sequence lasts, in ms. */
const frameMs = (state: AgentBarState, columns: number): number =>
  state === "connecting" || state === "initializing" ? 2000 / columns : state === "thinking" ? 150 : state === "listening" ? 500 : 1000;

/** The lit bars now: steps through `barSequence`; under reduced motion it holds the first frame. */
function useLitBars(state: AgentBarState, columns: number): number[] {
  const sequence = useMemo(() => barSequence(state, columns), [state, columns]);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (sequence.length < 2 || prefersReducedMotion() || typeof requestAnimationFrame !== "function") return;
    const interval = frameMs(state, columns);
    let started = performance.now();
    let id = 0;
    const tick = (now: number): void => {
      if (now - started >= interval) {
        started = now;
        setFrame((f) => (f + 1) % sequence.length);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [sequence, state, columns]);
  return sequence[frame % sequence.length] ?? [];
}

/** Whether the bars follow `level()` in this state: only while listening (the level is the person's input). */
export function levelDriven(state: AgentBarState): boolean {
  return state === "listening";
}

/**
 * Bar `index`'s speaking wave, which needs no level: from `min` to a peak that is tallest in the middle, each bar on
 * its own period and phase so the row ripples. Heights in %, times in ms.
 */
export function speakingWave(index: number, count: number, min: number, max: number) {
  const half = (count - 1) / 2;
  const peak = Math.max(min, max - (Math.abs(index - half) / Math.max(1, half)) * (max - min) * 0.5);
  return { from: min, to: peak, duration: 520 + (index % 3) * 140, delay: -((index * 97) % 600) };
}

/** A bar's height for a level: louder in the middle, never below `min` or above `max` (both in %). */
export function barHeight(level: number, index: number, count: number, min: number, max: number, time: number): number {
  const half = (count - 1) / 2;
  const shape = 1 - (Math.abs(index - half) / Math.max(1, half)) * 0.5;
  const drift = 0.8 + 0.2 * Math.sin(time * 5 + index * 0.7);
  return Math.min(max, Math.max(min, level * shape * drift * 100 + 5));
}

export function AgentBarVisualizer({
  state = "idle",
  level,
  barCount = 15,
  minHeight = 20,
  maxHeight = 100,
  centerAlign = false,
  className,
  style,
  ...props
}: AgentBarVisualizerProps) {
  const lit = useLitBars(state, barCount);
  const bars = useRef<(HTMLDivElement | null)[]>([]);
  const moving = levelDriven(state);

  // ---------- speaking: a wave on each bar's transform, run by the browser (no level, no frame loop) ----------
  useEffect(() => {
    if (state !== "speaking") return;
    const els = bars.current.filter((bar): bar is HTMLDivElement => !!bar);
    if (prefersReducedMotion()) {
      // still bars in the wave's shape
      els.forEach((bar, i) => {
        bar.style.setProperty("transform", `scaleY(${speakingWave(i, barCount, minHeight, maxHeight).to / 100})`);
      });
      return () => {
        for (const bar of els) bar.style.removeProperty("transform");
      };
    }
    const animations = els.flatMap((bar, i) => {
      if (typeof bar.animate !== "function") return [];
      const wave = speakingWave(i, barCount, minHeight, maxHeight);
      return [
        bar.animate([{ transform: `scaleY(${wave.from / 100})` }, { transform: `scaleY(${wave.to / 100})` }], {
          duration: wave.duration,
          delay: wave.delay,
          direction: "alternate",
          easing: "ease-in-out",
          iterations: Number.POSITIVE_INFINITY,
        }),
      ];
    });
    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [state, barCount, minHeight, maxHeight]);

  // ---------- listening: the level, once per frame, as each bar's scale (no React render per frame) ----------
  useEffect(() => {
    const reset = (): void => {
      for (const bar of bars.current) bar?.style.removeProperty("transform");
    };
    reset();
    if (!moving || !level || prefersReducedMotion() || typeof requestAnimationFrame !== "function") return;
    const start = performance.now();
    let id = 0;
    const tick = (now: number): void => {
      const value = Math.max(0, Math.min(1, level()));
      const time = (now - start) / 1000;
      bars.current.forEach((bar, i) => {
        bar?.style.setProperty("transform", `scaleY(${barHeight(value, i, barCount, minHeight, maxHeight, time) / 100})`);
      });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      reset();
    };
  }, [moving, level, barCount, minHeight, maxHeight]);

  return (
    <div
      aria-hidden="true"
      data-state={state}
      style={{ ...style, ["--agent-bar-min" as string]: String(minHeight / 100) }}
      className={cn(
        "relative flex h-32 w-full justify-center gap-1.5 overflow-hidden rounded-lg bg-muted p-4",
        centerAlign ? "items-center" : "items-end",
        className,
      )}
      {...props}
    >
      {Array.from({ length: barCount }, (_, i) => (
        <div
          // the bars never reorder: the position is the identity
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          data-highlighted={lit.includes(i)}
          className={cn(
            // the resting height comes from the container's custom property; the frame loop writes the moving one inline
            "h-full max-w-3 min-w-2 flex-1 rounded-full bg-border [transform:scaleY(var(--agent-bar-min))] transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
            centerAlign ? "origin-center" : "origin-bottom",
            "data-[highlighted=true]:bg-primary",
            state === "speaking" && "bg-primary",
            state === "thinking" && lit.includes(i) && "animate-pulse [animation-duration:300ms] motion-reduce:animate-none",
          )}
        />
      ))}
    </div>
  );
}
