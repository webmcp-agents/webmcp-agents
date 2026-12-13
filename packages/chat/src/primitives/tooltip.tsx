/**
 * Tooltip: shadcn's aria-nova `tooltip` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `TooltipTrigger` /
 * `Tooltip`, edited for the chat (design D1): `wa:` classes; tw-animate-css's enter/exit classes became the chat's
 * own `animate-enter` / `animate-exit` (keyframes in tokens.css, still under reduced motion); the arrow was dropped
 * (it needed arbitrary values). The tooltip renders in React Aria's portal: put the chat under `ChatPortal`
 * (`./portal`) so it lands inside `.wa-chat` and gets the chat's tokens. Internal to the package.
 */
import { Children, type ComponentProps, type ReactNode } from "react";
import { Focusable, Tooltip as TooltipPrimitive, TooltipTrigger as TooltipTriggerPrimitive } from "react-aria-components";
import { cn } from "./cn";

/** Props of `TooltipTrigger`: React Aria's, with `delay` defaulting to 0 like shadcn's. */
export type TooltipTriggerProps = ComponentProps<typeof TooltipTriggerPrimitive>;

/**
 * Pairs a control with its tooltip: the first child is the control (a focusable element that takes a ref, such as
 * `Button`), the second the `Tooltip`. Shown on hover and on keyboard focus, never on touch.
 */
export function TooltipTrigger({ delay = 0, children, ...props }: TooltipTriggerProps) {
  const [trigger, tooltip] = Children.toArray(children);
  return (
    <TooltipTriggerPrimitive data-slot="tooltip-trigger" delay={delay} {...props}>
      <Focusable>{trigger as ComponentProps<typeof Focusable>["children"]}</Focusable>
      {tooltip}
    </TooltipTriggerPrimitive>
  );
}

/** Props of `Tooltip`. */
export type TooltipProps = Omit<ComponentProps<typeof TooltipPrimitive>, "children" | "className"> & {
  /** Extra classes. */
  className?: string;
  /** The tooltip's text. */
  children?: ReactNode;
};

/** The tooltip itself. */
export function Tooltip({ className, placement = "top", offset = 4, crossOffset = 0, children, ...props }: TooltipProps) {
  return (
    <TooltipPrimitive
      data-slot="tooltip-content"
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      className={cn(
        "wa:z-50 wa:inline-flex wa:w-fit wa:max-w-status-max wa:origin-(--trigger-anchor-point) wa:items-center wa:gap-1.5 wa:rounded-control wa:bg-foreground wa:px-3 wa:py-1.5 wa:font-sans wa:text-xs wa:text-background wa:data-entering:animate-enter wa:data-exiting:animate-exit",
        className,
      )}
      {...props}
    >
      {children}
    </TooltipPrimitive>
  );
}
