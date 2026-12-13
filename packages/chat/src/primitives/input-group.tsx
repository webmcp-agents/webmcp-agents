/**
 * Input group: shadcn's aria-nova `input-group` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Group`, edited for
 * the chat (design D1): `wa:` classes on tokens; the frame takes the input's state borders (hover, focus, error,
 * disabled from the input-line and disabled tokens, D10) and an optional focus underline (`input-underline`, a DGA
 * look; 0 px by default); the combobox and popover exceptions were dropped (no combobox inside the chat). A field
 * with addons around it: the composer is a textarea with its buttons in a `block-end` addon. Internal to the
 * package.
 */
import { type ComponentProps, forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Group, type GroupProps } from "react-aria-components";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";
import { Input } from "./input";
import { Textarea } from "./textarea";

/** Props of `InputGroup`: React Aria's `GroupProps` with a string `className`. */
export type InputGroupProps = Omit<GroupProps, "className"> & {
  /** Extra classes. */
  className?: string;
  /**
   * While focused, draw a ring around the whole frame (the composer's pill) as well as the focus underline, in one
   * `box-shadow` (`field-ring`): two utilities that both set it would hide each other. Default `false`: the
   * underline alone (`input-underline`, 0 thick unless a theme sets `size.inputUnderline`).
   */
  focusRing?: boolean;
};

/**
 * The frame. React Aria's `Group` gives it `data-hovered`, `data-focus-within` and `data-disabled`; `isInvalid`
 * gives it `data-invalid` (the error border).
 */
export function InputGroup({ className, focusRing = false, ...props }: InputGroupProps) {
  return (
    <Group
      data-slot="input-group"
      className={cn(
        "wa:group/input-group wa:relative wa:flex wa:w-full wa:min-w-0 wa:items-center wa:rounded-composer wa:border wa:border-input wa:bg-input-background wa:field-motion wa:outline-none wa:motion-reduce:transition-none wa:has-[>[data-align=block-end]]:flex-col wa:has-[>[data-align=block-start]]:flex-col wa:data-hovered:border-input-hover wa:data-focus-within:border-input-focus wa:data-invalid:border-input-error wa:data-disabled:border-disabled-border",
        focusRing ? "wa:data-focus-within:field-ring" : "wa:data-focus-within:input-underline",
        className,
      )}
      {...props}
    />
  );
}

/** The addon classes for its place: either side of the control (`inline-*`) or above / below it (`block-*`). */
export const inputGroupAddonVariants = cva(
  "wa:flex wa:h-auto wa:items-center wa:gap-1 wa:py-1.5 wa:text-sm wa:font-medium wa:text-muted-foreground wa:select-none wa:group-data-disabled/input-group:text-disabled-subtle-foreground",
  {
    variants: {
      align: {
        "inline-start": "wa:order-first wa:ps-2",
        "inline-end": "wa:order-last wa:pe-2",
        "block-start": "wa:order-first wa:w-full wa:justify-start wa:px-2 wa:pt-2",
        "block-end": "wa:order-last wa:w-full wa:justify-between wa:px-2 wa:pb-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

/** Props of `InputGroupAddon`. */
export type InputGroupAddonProps = ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>;

/**
 * Text or buttons beside the control. A click on the addon's empty space focuses the control, as on a single
 * field; a click on a button inside it does not.
 */
export function InputGroupAddon({ className, align = "inline-start", onClick, ...props }: InputGroupAddonProps) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a pointer convenience; the control is reachable by Tab itself
    // biome-ignore lint/a11y/useSemanticElements: shadcn's markup; a <fieldset> would bring its own border and legend rules
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || (event.target as HTMLElement).closest("button")) return;
        event.currentTarget.parentElement?.querySelector<HTMLElement>("input, textarea")?.focus();
      }}
      {...props}
    />
  );
}

/** A button inside the group: a `Button`, ghost and icon-sized by default. */
export const InputGroupButton = forwardRef<HTMLButtonElement, ButtonProps>(function InputGroupButton(
  { className, variant = "ghost", size = "icon-sm", ...props },
  ref,
) {
  return (
    <Button
      ref={ref}
      data-slot="input-group-button"
      variant={variant}
      size={size}
      // no shadow of its own, but the focus ring's gap (a box-shadow) still shows on keyboard focus
      className={cn("wa:not-data-focus-visible:shadow-none", className)}
      {...props}
    />
  );
});

/** Plain text inside an addon. */
export function InputGroupText({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="input-group-text"
      className={cn("wa:flex wa:items-center wa:gap-2 wa:text-sm wa:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The group's single-line control: an `Input` without its own frame. */
export const InputGroupInput = forwardRef<HTMLInputElement, ComponentProps<typeof Input>>(function InputGroupInput(
  { className, ...props },
  ref,
) {
  return (
    <Input
      ref={ref}
      data-slot="input-group-control"
      className={cn(
        "wa:flex-1 wa:rounded-none wa:border-0 wa:bg-transparent wa:shadow-none wa:data-focus-visible:shadow-none wa:data-focus-visible:outline-none",
        className as string | undefined,
      )}
      {...props}
    />
  );
});

/** The group's multi-line control: a `Textarea` without its own frame. */
export const InputGroupTextarea = forwardRef<HTMLTextAreaElement, ComponentProps<typeof Textarea>>(function InputGroupTextarea(
  { className, ...props },
  ref,
) {
  return (
    <Textarea
      ref={ref}
      data-slot="input-group-control"
      className={cn(
        "wa:w-full wa:flex-1 wa:rounded-none wa:border-0 wa:bg-transparent wa:px-3 wa:py-2.5 wa:shadow-none wa:data-focus-visible:shadow-none wa:data-focus-visible:outline-none",
        className as string | undefined,
      )}
      {...props}
    />
  );
});
