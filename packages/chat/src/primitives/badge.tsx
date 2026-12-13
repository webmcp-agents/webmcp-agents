/**
 * Badge: shadcn's aria-nova `badge` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:` classes
 * on tokens; the `render` escape hatch and link hover styles were dropped (a badge in the chat is never a link).
 * Internal to the package.
 */
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/** The badge classes: `default`, `secondary`, `destructive`, `outline`. */
export const badgeVariants = cva(
  "wa:inline-flex wa:h-5 wa:w-fit wa:shrink-0 wa:items-center wa:justify-center wa:gap-1 wa:overflow-hidden wa:rounded-pill wa:border wa:border-transparent wa:px-2 wa:py-0.5 wa:text-xs wa:font-medium wa:whitespace-nowrap wa:[&>svg]:pointer-events-none wa:[&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "wa:bg-primary wa:text-primary-foreground",
        secondary: "wa:bg-secondary wa:text-secondary-foreground",
        destructive: "wa:bg-error-background wa:text-destructive",
        outline: "wa:border-border wa:text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** Props of `Badge`. */
export type BadgeProps = ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

/** A small label (a model's state, "optional"). */
export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return <span data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />;
}
