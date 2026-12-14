/**
 * Checkbox: shadcn's aria-nova `checkbox` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Checkbox`, edited for the
 * chat (design D1): `wa:` classes on tokens, the check is the chat's own icon, the box's radius is the `xs` radius
 * token instead of `rounded-[4px]`. Used only by the `/ui` catalog (`ask_choice` with several answers): never import
 * it from the main entry (design D3, checked by scripts/check-build.mjs). Internal to the package.
 */
import {
  CheckboxGroup as CheckboxGroupPrimitive,
  type CheckboxGroupProps,
  Checkbox as CheckboxPrimitive,
  type CheckboxProps,
  composeRenderProps,
} from "react-aria-components";
import { Icon } from "../components/icons";
import { cn } from "./cn";

/** A checkbox: the box, then its label (the children). `isSelected` + `onChange`. */
export function Checkbox({ className, children, ...props }: Omit<CheckboxProps, "className"> & { className?: string }) {
  return (
    <CheckboxPrimitive
      data-slot="checkbox"
      className={cn(
        "wa:group/checkbox wa:flex wa:cursor-pointer wa:items-center wa:gap-2 wa:text-sm wa:data-disabled:cursor-not-allowed wa:data-disabled:text-disabled-subtle-foreground",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected, isIndeterminate }) => (
        <>
          <span
            data-slot="checkbox-indicator"
            aria-hidden="true"
            className="wa:flex wa:size-4 wa:shrink-0 wa:items-center wa:justify-center wa:rounded-xs wa:border wa:border-input wa:bg-input-background wa:text-primary-foreground wa:transition-colors wa:group-data-hovered/checkbox:border-input-hover wa:group-data-focus-visible/checkbox:focus-ring wa:group-data-invalid/checkbox:border-input-error wa:group-data-selected/checkbox:border-primary wa:group-data-selected/checkbox:bg-primary wa:group-data-indeterminate/checkbox:border-primary wa:group-data-indeterminate/checkbox:bg-primary wa:group-data-disabled/checkbox:border-disabled-border wa:group-data-disabled/checkbox:bg-disabled wa:[&>svg]:size-3"
          >
            {isSelected || isIndeterminate ? <Icon name="check" /> : null}
          </span>
          {children}
        </>
      ))}
    </CheckboxPrimitive>
  );
}

/** A group of checkboxes with one label: `value` (the checked values) + `onChange`. Each checkbox needs a `value`. */
export function CheckboxGroup({
  className,
  ...props
}: Omit<CheckboxGroupProps, "className"> & { /** Extra classes. */ className?: string }) {
  return <CheckboxGroupPrimitive data-slot="checkbox-group" className={cn("wa:grid wa:w-full wa:gap-2", className)} {...props} />;
}
