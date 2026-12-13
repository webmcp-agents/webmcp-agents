/**
 * The docked layout's logic: the panel sits at the side of the page and the page makes room for it (the body gets a
 * margin), instead of floating over what the agent is working on. Its width is the person's to choose, by dragging
 * the inner edge or with the arrow keys (`use-resize-handle.ts`), and is remembered. On narrow screens the panel is a
 * bottom sheet and nothing docks. Moved out of `components/dock.tsx` (design D7).
 */
import { useEffect, useState } from "react";
import { partSelector } from "./part-selector";

const WIDTH_KEY = "web-agents:chat:width";
const DEFAULT_WIDTH = 380;

/** The narrowest the docked panel may be, in CSS pixels. */
export const MIN_DOCK_WIDTH = 320;

/** Below this the panel is a bottom sheet (see chat.css). */
export const DOCK_QUERY = "(min-width: 640px)";

/** The widest the docked panel may be now: never wider than leaves the page 360 px, and never over 720. */
export const maxDockWidth = (): number =>
  Math.max(MIN_DOCK_WIDTH, Math.min(720, (typeof window === "undefined" ? 1280 : window.innerWidth) - 360));

/** `w` rounded and kept between `MIN_DOCK_WIDTH` and `maxDockWidth()`. */
export const clampDockWidth = (w: number): number => Math.round(Math.min(maxDockWidth(), Math.max(MIN_DOCK_WIDTH, w)));

/** The width the person chose last time, or `undefined`. */
function savedWidth(): number | undefined {
  try {
    const w = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(w) && w > 0 ? clampDockWidth(w) : undefined;
  } catch {
    return undefined;
  }
}

/** The theme's first docked width (`--wa-chat-size-dock-width`, in px), or `undefined` when unset or not in px. */
function themedWidth(host: HTMLElement | null): number | undefined {
  if (!host || typeof getComputedStyle === "undefined") return undefined;
  const value = getComputedStyle(host).getPropertyValue("--wa-chat--size-dock-width").trim();
  const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
  return px ? clampDockWidth(Number(px[1])) : undefined;
}

/** The physical side the panel docks on (the chat's direction is already applied). */
export type DockSide = "left" | "right";

/** What `useDock` returns. */
export interface DockState {
  /** The panel is docked right now (false on a phone, where it is a bottom sheet, and while closed). */
  active: boolean;
  /** The panel's width, in CSS pixels. */
  width: number;
  /** Sets the width (clamped) and remembers it. */
  setWidth(w: number): void;
}

/**
 * The panel's width, and while `docked` (open) on a wide screen the page's margin on `side`. With no saved width,
 * the first width is the theme's `size.dockWidth` (380 px by default).
 */
export function useDock(docked: boolean, side: DockSide, host: HTMLElement | null = null): DockState {
  const [width, setWidthState] = useState(() => savedWidth() ?? DEFAULT_WIDTH);
  useEffect(() => {
    if (savedWidth() !== undefined) return;
    const themed = themedWidth(host);
    if (themed !== undefined) setWidthState(themed);
  }, [host]);
  const [wide, setWide] = useState(() => typeof window !== "undefined" && matchMedia(DOCK_QUERY).matches);

  // A narrower window shrinks the panel too, so the page keeps its 360 px.
  useEffect(() => {
    const list = matchMedia(DOCK_QUERY);
    const onChange = (): void => setWide(list.matches);
    const onResize = (): void => setWidthState((w) => clampDockWidth(w));
    list.addEventListener("change", onChange);
    window.addEventListener("resize", onResize);
    return () => {
      list.removeEventListener("change", onChange);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // The page makes room: the body gets a margin, and `--wa-chat-inset-left|right` (0.4.0) and
  // `--wa-chat-space-inset-left|right` tell other fixed UI (a drawer, the devtools) to keep clear of that side.
  useEffect(() => {
    if (!docked || !wide) return;
    const root = document.documentElement;
    const names = [`--wa-chat-inset-${side}`, `--wa-chat-space-inset-${side}`];
    root.dataset.waChatDock = side;
    for (const name of names) root.style.setProperty(name, `${width}px`);
    return () => {
      delete root.dataset.waChatDock;
      for (const name of names) root.style.removeProperty(name);
    };
  }, [docked, wide, side, width]);

  const setWidth = (w: number): void => {
    const next = clampDockWidth(w);
    setWidthState(next);
    try {
      localStorage.setItem(WIDTH_KEY, String(next));
    } catch {
      // only a preference
    }
  };
  return { active: docked && wide, width, setWidth };
}

/**
 * On a narrow screen the open panel is a sheet whose composer sits at the bottom corner, where other fixed UI (the
 * devtools launcher) also sits. While it is open, `--wa-chat-inset-bottom` on <html> is the room from the viewport's
 * bottom to the composer's top, so that UI can keep clear of the composer the way it keeps clear of a docked side.
 * The composer is found by its part name (design D18), so a replaced composer that spreads its `partProps` counts.
 */
export function useSheetInset(open: boolean, host: HTMLElement | null): void {
  useEffect(() => {
    if (!open || !host || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const list = matchMedia(DOCK_QUERY);
    const name = "--wa-chat-inset-bottom";
    const find = (): HTMLElement | null => host.querySelector<HTMLElement>(partSelector("composer"));
    const measure = (): void => {
      const composer = find();
      if (list.matches || !composer) {
        root.style.removeProperty(name);
        return;
      }
      const room = Math.max(0, Math.round(window.innerHeight - composer.getBoundingClientRect().top));
      root.style.setProperty(name, `${room}px`);
    };
    const composer = find();
    const observer = new ResizeObserver(measure);
    if (composer) observer.observe(composer);
    // the panel opens with a short transition: measure again once it has settled
    const settle = setTimeout(measure, 300);
    measure();
    list.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(settle);
      observer.disconnect();
      list.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      root.style.removeProperty(name);
    };
  }, [open, host]);
}
