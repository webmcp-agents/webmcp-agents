/**
 * Bubble: shadcn's aria-nova `bubble` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:`
 * classes; the variants read the chat's bubble tokens (`user`, `assistant`) and state tokens instead of opacity and
 * `color-mix` arbitrary values; `tinted` and the reactions were dropped (the chat has neither). Internal to the
 * package.
 */
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/** Bubbles that belong together, stacked. */
export function BubbleGroup({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="bubble-group" className={cn("wa:flex wa:min-w-0 wa:flex-col wa:gap-1", className)} {...props} />;
}

/**
 * The bubble classes for a variant: `user` (the person's turn), `assistant`, `outline`, `ghost` (text with no
 * surface) and `destructive` (an error).
 */
export const bubbleVariants = cva(
  "wa:group/bubble wa:relative wa:flex wa:w-fit wa:max-w-bubble-max wa:min-w-0 wa:flex-col wa:gap-1 wa:data-[align=end]:self-end wa:data-[variant=ghost]:max-w-full",
  {
    variants: {
      variant: {
        user: "wa:*:data-[slot=bubble-content]:bg-user-bubble wa:*:data-[slot=bubble-content]:text-user-bubble-foreground",
        assistant: "wa:*:data-[slot=bubble-content]:bg-assistant-bubble wa:*:data-[slot=bubble-content]:text-assistant-bubble-foreground",
        outline:
          "wa:*:data-[slot=bubble-content]:border-border wa:*:data-[slot=bubble-content]:bg-background wa:*:data-[slot=bubble-content]:text-foreground",
        ghost:
          "wa:*:data-[slot=bubble-content]:rounded-none wa:*:data-[slot=bubble-content]:bg-transparent wa:*:data-[slot=bubble-content]:p-0 wa:*:data-[slot=bubble-content]:text-foreground",
        destructive: "wa:*:data-[slot=bubble-content]:bg-error-background wa:*:data-[slot=bubble-content]:text-destructive",
      },
    },
    defaultVariants: {
      variant: "assistant",
    },
  },
);

/** Props of `Bubble`. */
export type BubbleProps = ComponentProps<"div"> &
  VariantProps<typeof bubbleVariants> & {
    /** Which side the bubble sits on (logical: RTL mirrors). Default `"start"`. */
    align?: "start" | "end";
  };

/** The frame of one bubble; its surface is the `BubbleContent` inside. */
export function Bubble({ variant = "assistant", align = "start", className, ...props }: BubbleProps) {
  return (
    <div data-slot="bubble" data-variant={variant} data-align={align} className={cn(bubbleVariants({ variant }), className)} {...props} />
  );
}

/** The bubble's surface and text. */
export function BubbleContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="bubble-content"
      className={cn(
        "wa:w-fit wa:max-w-full wa:min-w-0 wa:overflow-hidden wa:rounded-bubble wa:border wa:border-transparent wa:px-3 wa:py-2 wa:text-sm wa:leading-normal wa:wrap-break-word wa:group-data-[align=end]/bubble:self-end",
        className,
      )}
      {...props}
    />
  );
}
