/**
 * Marker: shadcn's aria-nova `marker` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:`
 * classes; the `render` escape hatch was dropped (the chat always renders a `div` or passes `role`). A one-line note
 * in the conversation (a step, "Thought for 3 seconds", a divider). Internal to the package.
 */
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/** The marker classes: `default` (icon + text), `separator` (text between two rules), `border` (underlined). */
export const markerVariants = cva(
  "wa:group/marker wa:relative wa:flex wa:min-h-4 wa:w-full wa:items-center wa:gap-2 wa:text-start wa:text-sm wa:text-muted-foreground",
  {
    variants: {
      variant: {
        default: "",
        separator:
          "wa:before:me-1 wa:before:h-px wa:before:min-w-0 wa:before:flex-1 wa:before:bg-border wa:after:ms-1 wa:after:h-px wa:after:min-w-0 wa:after:flex-1 wa:after:bg-border",
        border: "wa:border-b wa:border-border wa:pb-2",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** Props of `Marker`. */
export type MarkerProps = ComponentProps<"div"> & VariantProps<typeof markerVariants>;

/** A one-line note. */
export function Marker({ className, variant = "default", ...props }: MarkerProps) {
  return <div data-slot="marker" data-variant={variant} className={cn(markerVariants({ variant }), className)} {...props} />;
}

/** The marker's icon, hidden from assistive technology (the text says it). */
export function MarkerIcon({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="marker-icon"
      aria-hidden="true"
      className={cn("wa:inline-flex wa:size-4 wa:shrink-0 wa:[&_svg]:size-full", className)}
      {...props}
    />
  );
}

/** The marker's text. */
export function MarkerContent({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="marker-content"
      className={cn(
        "wa:min-w-0 wa:wrap-break-word wa:group-data-[variant=separator]/marker:flex-none wa:group-data-[variant=separator]/marker:text-center",
        className,
      )}
      {...props}
    />
  );
}
