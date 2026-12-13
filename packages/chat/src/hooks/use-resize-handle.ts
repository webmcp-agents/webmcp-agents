import type { KeyboardEvent, PointerEvent } from "react";
import type { ChatResizeHandleProps } from "../customize/types";
import { type DockSide, MIN_DOCK_WIDTH, maxDockWidth } from "./use-dock";

/** Options of `useResizeHandle`. */
export interface UseResizeHandleOptions {
  /** The physical side the panel is docked on. */
  side: DockSide;
  /** The panel's width now, in CSS pixels. */
  width: number;
  /** Sets a width (the dock clamps it). */
  onResize(width: number): void;
  /** The handle's accessible name, in the page's language. */
  label: string;
  /** Its tooltip: how to use it, in the page's language. */
  hint: string;
  /** Formats a fraction as a percent in the page's language (`t.format.percent`). Default: `Math.round(f * 100)%`. */
  formatPercent?: (fraction: number) => string;
}

/** What `useResizeHandle` returns: `components.ResizeHandle`'s props, and the value text the built-in handle reads. */
export interface ResizeHandleState extends ChatResizeHandleProps {
  /** The width as a share of the window, for `aria-valuetext` (a pixel count means little when heard). */
  valueText: string;
}

/** How far one arrow press moves the edge, in CSS pixels (`big` with Shift). */
export const RESIZE_STEP = { small: 16, big: 64 } as const;

/**
 * The width a key sets, or `undefined` for a key the handle ignores. The arrow that points away from the page's edge
 * widens the panel (Left when docked on the right); Shift takes bigger steps; Home and End go to the limits.
 */
export function resizeKeyWidth(
  key: string,
  shift: boolean,
  side: DockSide,
  width: number,
  limits: { min: number; max: number },
): number | undefined {
  const step = shift ? RESIZE_STEP.big : RESIZE_STEP.small;
  const grow = side === "right" ? "ArrowLeft" : "ArrowRight";
  const shrink = side === "right" ? "ArrowRight" : "ArrowLeft";
  if (key === grow) return width + step;
  if (key === shrink) return width - step;
  if (key === "Home") return limits.min;
  if (key === "End") return limits.max;
  return undefined;
}

/**
 * The resize handle's behaviour: a pointer drag that follows the pointer to the window's edge (with pointer capture,
 * so the drag survives leaving the handle), and the keys of `resizeKeyWidth`. While a drag runs, `<html>` carries
 * `data-wa-chat-resizing` (the page's text is not selected meanwhile; tokens.css). The built-in handle and a
 * `components.ResizeHandle` get the same result (design D8).
 */
export function useResizeHandle({ side, width, onResize, label, hint, formatPercent }: UseResizeHandleOptions): ResizeHandleState {
  const min = MIN_DOCK_WIDTH;
  const max = maxDockWidth();

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const move = (ev: globalThis.PointerEvent): void => onResize(side === "right" ? window.innerWidth - ev.clientX : ev.clientX);
    const up = (): void => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      document.documentElement.removeAttribute("data-wa-chat-resizing");
    };
    document.documentElement.setAttribute("data-wa-chat-resizing", "");
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const next = resizeKeyWidth(e.key, e.shiftKey, side, width, { min, max });
    if (next === undefined) return;
    e.preventDefault();
    onResize(next);
  }

  const share = typeof window === "undefined" || !window.innerWidth ? 0 : width / window.innerWidth;
  return {
    side,
    width,
    min,
    max,
    label,
    hint,
    resize: onResize,
    onPointerDown,
    onKeyDown,
    valueText: formatPercent ? formatPercent(share) : `${Math.round(share * 100)}%`,
  };
}
