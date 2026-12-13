/**
 * Input: shadcn's aria-nova `input` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Input`, edited for the chat
 * (design D1): `wa:` classes; hover, focus, error and read-only borders read the input-line state tokens (D10),
 * disabled reads the disabled tokens instead of an opacity, focus is the `focus-ring` utility, the `md:text-sm`
 * step and the file-input styles were dropped. Internal to the package.
 */
import { forwardRef } from "react";
import { composeRenderProps, Input as InputPrimitive, type InputProps } from "react-aria-components";
import { cn } from "./cn";

/** The classes every single-line and multi-line field shares (also used by `Textarea`). */
export const inputClasses =
  "wa:w-full wa:min-w-0 wa:rounded-control wa:border wa:border-input wa:bg-input-background wa:px-2.5 wa:py-1 wa:font-sans wa:text-base wa:text-foreground wa:transition-colors wa:outline-none wa:placeholder:text-muted-foreground wa:data-hovered:not-data-focused:border-input-hover wa:data-focused:border-input-focus wa:data-focus-visible:focus-ring wa:data-disabled:cursor-not-allowed wa:data-disabled:border-disabled-border wa:data-disabled:text-disabled-subtle-foreground wa:data-invalid:border-input-error wa:read-only:border-input-readonly";

/**
 * A text input. Inside a `TextField` it takes its label, description and error state from React Aria's context;
 * alone it is a plain `<input>` with React Aria's hover and focus states.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, ...props }, ref) {
  return (
    <InputPrimitive
      ref={ref}
      data-slot="input"
      className={composeRenderProps(className, (className) => cn("wa:h-control-md", inputClasses, className))}
      {...props}
    />
  );
});
