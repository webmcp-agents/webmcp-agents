/**
 * Alert: shadcn's aria-nova `alert` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:` classes
 * on tokens; the icon column is a flex row instead of `grid-cols-[auto_1fr]`; `role` is a prop (an error that
 * arrives while the person is typing is `alert`, a standing note is `status`). Used only by the `/ui` catalog
 * (`show_alert`): never import it from the main entry (design D3, checked by scripts/check-build.mjs). Internal to
 * the package.
 */
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/** The alert classes: `default`, `destructive`, `success`. */
export const alertVariants = cva(
  "wa:group/alert wa:relative wa:flex wa:w-full wa:items-start wa:gap-2 wa:rounded-control wa:border wa:border-border wa:bg-card wa:px-2.5 wa:py-2 wa:text-start wa:text-sm wa:text-card-foreground wa:[&>svg]:mt-0.5 wa:[&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "",
        destructive: "wa:border-destructive wa:bg-error-background wa:text-destructive",
        success: "wa:border-success wa:text-success",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** Props of `Alert`. */
export type AlertProps = ComponentProps<"div"> & VariantProps<typeof alertVariants>;

/** A boxed note: an icon, then an `AlertContent` with a title and a description. */
export function Alert({ className, variant = "default", role = "alert", ...props }: AlertProps) {
  return <div data-slot="alert" data-variant={variant} role={role} className={cn(alertVariants({ variant }), className)} {...props} />;
}

/** The text column beside the icon. */
export function AlertContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="alert-content" className={cn("wa:flex wa:min-w-0 wa:flex-1 wa:flex-col wa:gap-0.5", className)} {...props} />;
}

/** The alert's title. */
export function AlertTitle({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="alert-title" className={cn("wa:font-medium", className)} {...props} />;
}

/** The alert's body. */
export function AlertDescription({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "wa:text-sm wa:text-pretty wa:text-muted-foreground wa:group-data-[variant=destructive]/alert:text-destructive",
        className,
      )}
      {...props}
    />
  );
}
