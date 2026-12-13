/**
 * Field: shadcn's aria-nova `field` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:` classes;
 * the container-query (`responsive`) orientation and the card-like checked label were dropped; `FieldError` takes
 * its messages as props (no `useMemo`). Used only by the `/ui` catalog's forms (`ask_form`): never import it from
 * the main entry (design D3, checked by scripts/check-build.mjs). Internal to the package.
 */
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";
import { Label } from "./label";

/** A set of fields with a legend. */
export function FieldSet({ className, ...props }: ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn("wa:m-0 wa:flex wa:min-w-0 wa:flex-col wa:gap-4 wa:border-0 wa:p-0", className)}
      {...props}
    />
  );
}

/** The set's legend; `variant="label"` for a label-sized one. */
export function FieldLegend({
  className,
  variant = "legend",
  ...props
}: ComponentProps<"legend"> & { /** Its size. */ variant?: "legend" | "label" }) {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn("wa:mb-1.5 wa:p-0 wa:font-medium wa:data-[variant=label]:text-sm wa:data-[variant=legend]:text-base", className)}
      {...props}
    />
  );
}

/** Fields stacked with room between them. */
export function FieldGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="field-group" className={cn("wa:group/field-group wa:flex wa:w-full wa:flex-col wa:gap-4", className)} {...props} />
  );
}

/** The field classes: `vertical` (label above) or `horizontal` (a checkbox and its label in a row). */
export const fieldVariants = cva("wa:group/field wa:flex wa:w-full wa:gap-2 wa:data-[invalid=true]:text-destructive", {
  variants: {
    orientation: {
      vertical: "wa:flex-col",
      horizontal: "wa:flex-row wa:items-center",
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

/** One field: its label, control, description and error. */
export function Field({ className, orientation = "vertical", ...props }: ComponentProps<"div"> & VariantProps<typeof fieldVariants>) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: shadcn's markup; FieldSet is the <fieldset>, a Field is one control
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  );
}

/** A label and its description stacked, beside a horizontal field's control. */
export function FieldContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="field-content" className={cn("wa:flex wa:flex-1 wa:flex-col wa:gap-0.5 wa:leading-snug", className)} {...props} />;
}

/** The field's label (a `Label`). */
export function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={cn("wa:w-fit wa:leading-snug", className as string | undefined)} {...props} />;
}

/** A label-looking title that is not a `<label>`. */
export function FieldTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="field-title"
      className={cn("wa:flex wa:w-fit wa:items-center wa:gap-2 wa:text-sm wa:font-medium", className)}
      {...props}
    />
  );
}

/** Help text under the control. */
export function FieldDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="field-description"
      className={cn("wa:m-0 wa:text-small wa:leading-normal wa:font-normal wa:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Props of `FieldError`. */
export type FieldErrorProps = ComponentProps<"div"> & {
  /** The messages; several become a list, none (and no children) renders nothing. */
  errors?: readonly (string | undefined)[];
  /**
   * Announce the error as it appears (`role="alert"`). Default `true`. `false` when focus moves to the field, which
   * reads its linked error itself: an alert as well would say it twice.
   */
  announce?: boolean;
};

/** The field's error, announced (`role="alert"`) unless `announce` is `false`. */
export function FieldError({ className, children, errors, announce = true, ...props }: FieldErrorProps) {
  const messages = [...new Set((errors ?? []).filter((e): e is string => Boolean(e)))];
  const content =
    children ??
    (messages.length > 1 ? (
      <ul className="wa:m-0 wa:ms-4 wa:flex wa:list-disc wa:flex-col wa:gap-1 wa:p-0">
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    ) : (
      messages[0]
    ));
  if (!content) return null;
  return (
    <div
      role={announce ? "alert" : undefined}
      data-slot="field-error"
      className={cn("wa:text-small wa:font-normal wa:text-destructive", className)}
      {...props}
    >
      {content}
    </div>
  );
}
