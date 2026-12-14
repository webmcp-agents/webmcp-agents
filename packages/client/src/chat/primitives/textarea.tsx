/**
 * Textarea: shadcn's aria-nova `textarea` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `TextArea`, edited for the
 * chat (design D1): the same token-based classes as `Input` (`inputClasses`); it grows with its content
 * (`field-sizing: content`) up to the input's max height. Internal to the package.
 */
import { forwardRef } from "react";
import { composeRenderProps, TextArea as TextareaPrimitive, type TextAreaProps } from "react-aria-components";
import { cn } from "./cn";
import { inputClasses } from "./input";

/** A multi-line text input that grows with its content between the input's min and max heights. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function Textarea({ className, ...props }, ref) {
  return (
    <TextareaPrimitive
      ref={ref}
      data-slot="textarea"
      className={composeRenderProps(className, (className) =>
        cn("wa:field-sizing-content wa:min-h-input-min wa:max-h-input-max wa:resize-none wa:py-2", inputClasses, className),
      )}
      {...props}
    />
  );
});
