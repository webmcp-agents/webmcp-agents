/**
 * The input level meter (D38): one CSS custom property, `--wa-chat-mic-level` (0–1), set on an element once per frame
 * while it is on. The bar itself is CSS. Under reduced motion nothing is polled and the property stays unset, so the
 * state shows without a moving meter (R-STT-10).
 */
import { type RefObject, useEffect } from "react";

/** The custom property the meter reads. */
export const LEVEL_PROPERTY = "--wa-chat-mic-level";

/**
 * Whether the person asked for reduced motion.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Poll `level()` every animation frame while `on`, and write it to `ref`'s `--wa-chat-mic-level`. Stops (and clears
 * the property) when `on` turns false, on unmount, and never runs under reduced motion.
 */
export function useLevelMeter(ref: RefObject<HTMLElement | null>, level: (() => number) | undefined, on: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || !level || prefersReducedMotion() || typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    const tick = (): void => {
      const value = Math.max(0, Math.min(1, level()));
      el.style.setProperty(LEVEL_PROPERTY, value.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty(LEVEL_PROPERTY);
    };
  }, [ref, level, on]);
}
