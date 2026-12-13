/**
 * Select: shadcn's aria-nova `select` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Select`, edited for the chat
 * (design D1): `wa:` classes on tokens; tw-animate-css classes became `animate-enter` / `animate-exit`; the chevron
 * and check are the chat's own icons; the search input was dropped (the chat's lists are short). The model picker and
 * the `ask_choice` dropdown are built on it. Its popover renders in React Aria's portal: keep the chat under
 * `ChatPortal` (`./portal`) so it lands inside `.wa-chat`. Internal to the package.
 */
import type { ComponentProps, ReactNode } from "react";
import {
  Button as ButtonPrimitive,
  composeRenderProps,
  Header as HeaderPrimitive,
  ListBoxItem as ListBoxItemPrimitive,
  ListBox as ListBoxPrimitive,
  ListBoxSection as ListBoxSectionPrimitive,
  type ListBoxProps,
  type ListBoxSectionProps,
  Popover as PopoverPrimitive,
  Select as SelectPrimitive,
  type SelectProps,
  SelectValue as SelectValuePrimitive,
  type SelectValueProps,
  Separator as SeparatorPrimitive,
} from "react-aria-components";
import { Icon } from "../components/icons";
import { cn } from "./cn";

/** The select: its `Label`, `SelectTrigger` and `SelectContent` go inside. `selectedKey` + `onSelectionChange`. */
export function Select<T extends object>({ className, ...props }: Omit<SelectProps<T>, "className"> & { className?: string }) {
  return <SelectPrimitive data-slot="select" className={cn("wa:flex wa:w-fit wa:flex-col wa:gap-1", className)} {...props} />;
}

/** A titled group of options. */
export function SelectGroup<T extends object>({ className, ...props }: ListBoxSectionProps<T>) {
  return <ListBoxSectionPrimitive data-slot="select-group" className={cn("wa:p-1", className)} {...props} />;
}

/** The chosen option's text in the trigger (its placeholder while nothing is chosen). */
export function SelectValue<T extends object>({ className, ...props }: Omit<SelectValueProps<T>, "className"> & { className?: string }) {
  return (
    <SelectValuePrimitive
      data-slot="select-value"
      className={cn("wa:flex wa:min-w-0 wa:flex-1 wa:truncate wa:text-start wa:data-placeholder:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Props of `SelectTrigger`. */
export type SelectTriggerProps = Omit<ComponentProps<typeof ButtonPrimitive>, "children" | "className"> & {
  /** Usually a `SelectValue`. */
  children?: ReactNode;
  /** Extra classes. */
  className?: string;
  /** `"sm"` for the compact header control. Default `"default"`. */
  size?: "sm" | "default";
};

/** The button that opens the list, with a chevron at its end. */
export function SelectTrigger({ className, size = "default", children, ...props }: SelectTriggerProps) {
  return (
    <ButtonPrimitive
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "wa:flex wa:w-full wa:cursor-pointer wa:items-center wa:justify-between wa:gap-1.5 wa:rounded-control wa:border wa:border-input wa:bg-input-background wa:ps-2.5 wa:pe-2 wa:font-sans wa:text-sm wa:whitespace-nowrap wa:text-foreground wa:transition-colors wa:outline-none wa:select-none wa:data-hovered:border-input-hover wa:data-focus-visible:focus-ring wa:data-disabled:cursor-not-allowed wa:data-disabled:border-disabled-border wa:data-disabled:text-disabled-subtle-foreground wa:data-[size=default]:h-control-md wa:data-[size=sm]:h-control-sm wa:[&_svg]:pointer-events-none wa:[&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children}
      <span aria-hidden="true" className="wa:inline-flex wa:text-muted-foreground">
        <Icon name="chevronDown" />
      </span>
    </ButtonPrimitive>
  );
}

/** Props of `SelectContent`: the popover's, with a string `className`. */
export type SelectContentProps = Omit<ComponentProps<typeof PopoverPrimitive>, "className" | "children"> & {
  /** Extra classes for the popover. */
  className?: string;
  /** The `SelectItem`s. */
  children?: ReactNode;
};

/** The popover with the list of options, as wide as the trigger at least. */
export function SelectContent({ className, children, placement = "bottom start", offset = 4, ...props }: SelectContentProps) {
  return (
    <PopoverPrimitive
      data-slot="select-content"
      placement={placement}
      offset={offset}
      className={cn(
        "wa:relative wa:isolate wa:z-50 wa:min-w-(--trigger-width) wa:origin-(--trigger-anchor-point) wa:overflow-y-auto wa:rounded-control wa:border wa:border-border wa:bg-popover wa:font-sans wa:text-popover-foreground wa:shadow-md wa:data-entering:animate-enter wa:data-exiting:animate-exit",
        className,
      )}
      {...props}
    >
      <ListBoxPrimitive data-slot="select-list" className="wa:p-1 wa:outline-none">
        {children}
      </ListBoxPrimitive>
    </PopoverPrimitive>
  );
}

/** A list of options outside a popover (React Aria's `ListBox`). */
export function SelectList<T extends object>({ className, ...props }: Omit<ListBoxProps<T>, "className"> & { className?: string }) {
  return <ListBoxPrimitive data-slot="select-list" className={cn("wa:p-1 wa:outline-none", className)} {...props} />;
}

/** A group's title. */
export function SelectLabel({ className, ...props }: ComponentProps<typeof HeaderPrimitive>) {
  return (
    <HeaderPrimitive
      data-slot="select-label"
      className={cn("wa:px-1.5 wa:py-1 wa:text-xs wa:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Props of `SelectItem`: React Aria's `ListBoxItem` props with a string `className`. */
export type SelectItemProps = Omit<ComponentProps<typeof ListBoxItemPrimitive>, "className"> & {
  /** Extra classes. */
  className?: string;
};

/** One option, with a check at its end while selected. Give `textValue` when its children are not a string. */
export function SelectItem({ className, children, ...props }: SelectItemProps) {
  return (
    <ListBoxItemPrimitive
      data-slot="select-item"
      textValue={typeof children === "string" ? children : undefined}
      className={cn(
        "wa:relative wa:flex wa:w-full wa:cursor-default wa:items-center wa:gap-1.5 wa:rounded-control wa:py-1 wa:ps-1.5 wa:pe-8 wa:text-sm wa:outline-none wa:select-none wa:data-focused:bg-ghost-hover wa:data-pressed:bg-ghost-pressed wa:data-disabled:text-disabled-subtle-foreground",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          <span className="wa:flex wa:min-w-0 wa:flex-1 wa:gap-2 wa:truncate">{children}</span>
          <span
            aria-hidden="true"
            className="wa:pointer-events-none wa:absolute wa:end-2 wa:flex wa:size-4 wa:items-center wa:justify-center"
          >
            {isSelected ? <Icon name="check" /> : null}
          </span>
        </>
      ))}
    </ListBoxItemPrimitive>
  );
}

/** A rule between groups. */
export function SelectSeparator({
  className,
  ...props
}: Omit<ComponentProps<typeof SeparatorPrimitive>, "className"> & { className?: string }) {
  return <SeparatorPrimitive data-slot="select-separator" className={cn("wa:my-1 wa:h-px wa:bg-border", className)} {...props} />;
}
