/**
 * Progress: shadcn's aria-nova `progress` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `ProgressBar`, edited for
 * the chat (design D1): `wa:` classes on tokens; the context between the parts was dropped (the bar reads the render
 * props directly); an indeterminate bar shimmers instead of filling. The on-device model download and voice consent
 * are built on it. Internal to the package.
 */
import type { HTMLAttributes, ReactNode } from "react";
import { Label as LabelPrimitive, type LabelProps, ProgressBar as ProgressPrimitive, type ProgressBarProps } from "react-aria-components";
import { cn } from "./cn";

/** Props of `Progress`. */
export type ProgressProps = Omit<ProgressBarProps, "children" | "className"> & {
  /** A `ProgressLabel` and anything else above the bar. */
  children?: ReactNode;
  /** Extra classes. */
  className?: string;
  /** Attributes for the filled part of the bar (a chat part's `data-wa-part` and class); its own classes come first. */
  indicatorProps?: HTMLAttributes<HTMLSpanElement>;
};

/**
 * A progress bar (`role="progressbar"`, value announced by React Aria). `value` between `minValue` and `maxValue`
 * (0–100 by default); `isIndeterminate` while the total is unknown.
 */
export function Progress({ className, children, indicatorProps, ...props }: ProgressProps) {
  return (
    <ProgressPrimitive data-slot="progress" className={cn("wa:flex wa:w-full wa:flex-wrap wa:gap-2", className)} {...props}>
      {({ percentage, isIndeterminate }) => (
        <>
          {children}
          <span
            data-slot="progress-track"
            className="wa:relative wa:flex wa:h-progress wa:w-full wa:items-center wa:overflow-hidden wa:rounded-full wa:bg-muted"
          >
            <span
              {...indicatorProps}
              data-slot="progress-indicator"
              data-indeterminate={isIndeterminate || undefined}
              className={cn(
                "wa:h-full wa:bg-primary wa:transition-all wa:motion-reduce:transition-none wa:data-indeterminate:animate-pulse",
                indicatorProps?.className,
              )}
              style={{ ...indicatorProps?.style, width: `${isIndeterminate ? 100 : (percentage ?? 0)}%` }}
            />
          </span>
        </>
      )}
    </ProgressPrimitive>
  );
}

/** The bar's label, wired to it by React Aria. */
export function ProgressLabel({ className, ...props }: LabelProps) {
  return <LabelPrimitive data-slot="progress-label" className={cn("wa:text-sm wa:font-medium", className)} {...props} />;
}
