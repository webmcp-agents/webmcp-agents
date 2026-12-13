/**
 * Text field: not in shadcn's aria-nova registry (it has no `text-field`); built on React Aria's `TextField` in the
 * same style as the vendored parts (design D1 deviation, see notes/foundation.md). A label, an `Input` or `Textarea`,
 * a description and an error, wired together by React Aria (ids, `aria-describedby`, `aria-invalid`). Internal to the
 * package.
 */
import type { ComponentProps } from "react";
import {
  FieldError as FieldErrorPrimitive,
  type FieldErrorProps,
  Text,
  TextField as TextFieldPrimitive,
  type TextFieldProps,
} from "react-aria-components";
import { cn } from "./cn";

/** The field. Put a `Label`, an `Input` (or `Textarea`), a `TextFieldDescription` and a `TextFieldError` inside. */
export function TextField({ className, ...props }: Omit<TextFieldProps, "className"> & { /** Extra classes. */ className?: string }) {
  return (
    <TextFieldPrimitive
      data-slot="text-field"
      className={cn("wa:group/text-field wa:flex wa:w-full wa:flex-col wa:gap-1", className)}
      {...props}
    />
  );
}

/** Help text, read with the input (`slot="description"`). */
export function TextFieldDescription({ className, ...props }: Omit<ComponentProps<typeof Text>, "slot">) {
  return (
    <Text
      slot="description"
      data-slot="text-field-description"
      className={cn("wa:text-small wa:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The validation message, shown while the field is invalid. */
export function TextFieldError({ className, ...props }: Omit<FieldErrorProps, "className"> & { /** Extra classes. */ className?: string }) {
  return <FieldErrorPrimitive data-slot="text-field-error" className={cn("wa:text-small wa:text-destructive", className)} {...props} />;
}
