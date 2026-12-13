/**
 * The docked panel's resize handle: its inner edge, a focusable window splitter. Markup only; the drag and the keys
 * are `hooks/use-resize-handle.ts`, the width and the page's margin `hooks/use-dock.ts`.
 */
import { slotProps, useChatContext, usePart } from "../customize/context";
import type { DockSide } from "../hooks/use-dock";
import { type ResizeHandleState, useResizeHandle } from "../hooks/use-resize-handle";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";

/** Props of `ResizeHandle`. */
export interface ResizeHandleProps {
  /** The physical side the panel is docked on. */
  side: DockSide;
  /** The panel's width now, in CSS pixels. */
  width: number;
  /** Sets a width (clamped by the dock). */
  onResize(width: number): void;
}

/**
 * The resize handle's slot (design D8): calls `useResizeHandle` once, then renders `components.ResizeHandle` with
 * its result when the page replaced it, else the built-in `ResizeHandleView`. Drag it, or focus it and use the arrow
 * keys (Shift for bigger steps), Home and End.
 */
export function ResizeHandle({ side, width, onResize }: ResizeHandleProps) {
  const ctx = useChatContext();
  const state = useResizeHandle({
    side,
    width,
    onResize,
    label: ctx.t("resize"),
    hint: ctx.t("resizeHint"),
    formatPercent: ctx.t.format.percent,
  });
  const Custom = ctx.components.ResizeHandle;
  if (Custom) {
    const { valueText: _valueText, ...props } = state;
    return <Custom {...slotProps(ctx, "resizer", "wa-chat__resize")} {...props} />;
  }
  return <ResizeHandleView {...state} />;
}

/** The built-in handle, markup only: a focusable separator with the width as its value and a tooltip on how to use it. */
export function ResizeHandleView({ label, hint, width, min, max, valueText, onPointerDown, onKeyDown }: ResizeHandleState) {
  const part = usePart();
  const handle = part("resizer", "wa-chat__resize");
  const tip = part("tooltip");
  return (
    <TooltipTrigger>
      {/* biome-ignore lint/a11y/useSemanticElements: a focusable window splitter (WAI-ARIA separator); <hr> can't take focus or keys */}
      <div
        {...handle}
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={width}
        aria-valuetext={valueText}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      />
      <Tooltip {...tip}>{hint}</Tooltip>
    </TooltipTrigger>
  );
}
