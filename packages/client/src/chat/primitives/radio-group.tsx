/**
 * Radio group: shadcn's aria-nova `radio-group` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `RadioGroup` /
 * `Radio`, edited for the chat (design D1): `wa:` classes on tokens, disabled reads the disabled tokens instead of an
 * opacity, the selected dot is centered with logical insets. The adapter switcher and the catalog's single-answer
 * question are built on it. Internal to the package.
 */
import {
  composeRenderProps,
  RadioGroup as RadioGroupPrimitive,
  type RadioGroupProps,
  Radio as RadioPrimitive,
  type RadioProps,
} from "react-aria-components";
import { cn } from "./cn";

/** The group: arrow keys move between options, Tab leaves the group. `value` + `onChange`. */
export function RadioGroup({ className, ...props }: Omit<RadioGroupProps, "className"> & { className?: string }) {
  return <RadioGroupPrimitive data-slot="radio-group" className={cn("wa:grid wa:w-full wa:gap-2", className)} {...props} />;
}

/** One option: the circle, then its label (the children). */
export function RadioGroupItem({ className, children, ...props }: Omit<RadioProps, "className"> & { className?: string }) {
  return (
    <RadioPrimitive
      data-slot="radio-group-item"
      className={cn(
        "wa:group/radio-group-item wa:flex wa:cursor-pointer wa:items-center wa:gap-2 wa:text-sm wa:data-disabled:cursor-not-allowed wa:data-disabled:text-disabled-subtle-foreground",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          <span
            data-slot="radio-group-indicator"
            aria-hidden="true"
            className="wa:relative wa:flex wa:size-4 wa:shrink-0 wa:items-center wa:justify-center wa:rounded-full wa:border wa:border-input wa:bg-input-background wa:transition-colors wa:group-data-hovered/radio-group-item:border-input-hover wa:group-data-focus-visible/radio-group-item:focus-ring wa:group-data-invalid/radio-group-item:border-input-error wa:group-data-selected/radio-group-item:border-primary wa:group-data-selected/radio-group-item:bg-primary wa:group-data-disabled/radio-group-item:border-disabled-border wa:group-data-disabled/radio-group-item:bg-disabled"
          >
            {isSelected ? <span className="wa:size-2 wa:rounded-full wa:bg-primary-foreground" /> : null}
          </span>
          {children}
        </>
      ))}
    </RadioPrimitive>
  );
}
