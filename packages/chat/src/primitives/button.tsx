/**
 * Button: shadcn's aria-nova `button` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Button` / `Link`, edited for
 * the chat (design D1): classes carry the `wa:` prefix, colors come from the state tokens (D10: hover, pressed,
 * selected and disabled each have their own token instead of an opacity), focus is the `focus-ring` utility, sizes are
 * the control-size tokens. Internal to the package.
 */
import { forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {
  Button as ButtonPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  Link as LinkPrimitive,
  type LinkProps as LinkPrimitiveProps,
} from "react-aria-components";
import { cn } from "./cn";

/**
 * The button classes for a variant and a size, for an element that must look like a button without being one.
 * Variants map onto the token families: `default` primary, `secondary` neutral, `ghost` subtle, `outline` outline,
 * `destructive` danger, `link` link.
 */
export const buttonVariants = cva(
  "wa:group/button wa:inline-flex wa:shrink-0 wa:cursor-pointer wa:items-center wa:justify-center wa:rounded-control wa:border wa:border-transparent wa:bg-clip-padding wa:font-sans wa:text-sm wa:font-medium wa:whitespace-nowrap wa:transition-colors wa:outline-none wa:select-none wa:data-focus-visible:focus-ring wa:data-disabled:cursor-not-allowed wa:[&_svg]:pointer-events-none wa:[&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "wa:bg-primary wa:text-primary-foreground wa:data-hovered:bg-primary-hover wa:data-pressed:bg-primary-pressed wa:aria-pressed:bg-primary-selected wa:aria-expanded:bg-primary-selected wa:data-disabled:bg-disabled wa:data-disabled:text-disabled-foreground",
        secondary:
          "wa:bg-secondary wa:text-secondary-foreground wa:data-hovered:bg-secondary-hover wa:data-pressed:bg-secondary-pressed wa:aria-pressed:bg-secondary-selected wa:aria-expanded:bg-secondary-selected wa:data-disabled:text-disabled-subtle-foreground",
        outline:
          "wa:border-border wa:bg-background wa:text-outline-foreground wa:data-hovered:bg-outline-hover wa:data-pressed:bg-outline-pressed wa:aria-pressed:bg-outline-selected wa:aria-expanded:bg-outline-selected wa:data-disabled:border-disabled-border wa:data-disabled:text-disabled-subtle-foreground",
        ghost:
          "wa:bg-transparent wa:text-ghost-foreground wa:data-hovered:bg-ghost-hover wa:data-hovered:text-foreground wa:data-pressed:bg-ghost-pressed wa:aria-pressed:bg-ghost-selected wa:aria-pressed:text-foreground wa:aria-expanded:bg-ghost-selected wa:data-disabled:text-disabled-subtle-foreground",
        destructive:
          "wa:bg-destructive wa:text-destructive-foreground wa:data-hovered:bg-destructive-hover wa:data-pressed:bg-destructive-pressed wa:aria-pressed:bg-destructive-selected wa:data-disabled:bg-disabled wa:data-disabled:text-disabled-foreground",
        link: "wa:bg-transparent wa:text-link wa:underline-offset-4 wa:data-hovered:text-link-hover wa:data-hovered:underline wa:data-pressed:text-link-pressed wa:data-disabled:text-disabled-subtle-foreground",
      },
      size: {
        default: "wa:h-control-md wa:gap-1.5 wa:px-2.5",
        xs: "wa:h-control-sm wa:gap-1 wa:px-2 wa:text-xs",
        sm: "wa:h-control-sm wa:gap-1 wa:px-2.5 wa:text-small",
        lg: "wa:h-control-lg wa:gap-1.5 wa:px-3",
        icon: "wa:size-control-md",
        "icon-xs": "wa:size-control-sm",
        "icon-sm": "wa:size-control-sm",
        "icon-lg": "wa:size-control-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** The variant and size props shared by `Button` and `LinkButton`. */
export type ButtonVariantProps = VariantProps<typeof buttonVariants>;

/** Props of `Button`: React Aria's `ButtonProps` with a plain string `className`, plus variant and size. */
export type ButtonProps = Omit<ButtonPrimitiveProps, "className"> &
  ButtonVariantProps & {
    /** Extra classes, merged after the variant's (an app's `classNames` part classes go here). */
    className?: string;
  };

/**
 * A button on React Aria's `Button`: press events that work the same for mouse, touch and keyboard, and the
 * `data-hovered` / `data-pressed` / `data-focus-visible` / `data-disabled` states the variants style. `onPress`, not
 * `onClick`; `isDisabled`, not `disabled`. A native `onClick` still fires (React Aria passes DOM props through), which
 * is what the confirm gate needs for its trusted click (D17). Takes a `ref` on React 18 too (`forwardRef`).
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "default", size = "default", ...props },
  ref,
) {
  return (
    <ButtonPrimitive
      ref={ref}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});

/** Props of `LinkButton`: React Aria's `LinkProps` with a plain string `className`, plus variant and size. */
export type LinkButtonProps = Omit<LinkPrimitiveProps, "className"> &
  ButtonVariantProps & {
    /** Extra classes, merged after the variant's. */
    className?: string;
  };

/** A link that looks like a button, on React Aria's `Link` (it keeps the link's role and its `href`). */
export const LinkButton = forwardRef<HTMLAnchorElement, LinkButtonProps>(function LinkButton(
  { className, variant = "default", size = "default", ...props },
  ref,
) {
  return (
    <LinkPrimitive
      ref={ref}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});
