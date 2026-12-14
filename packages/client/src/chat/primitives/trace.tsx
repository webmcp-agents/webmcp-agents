/**
 * Trace: shadcn's aria-nova `trace` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:`
 * classes on tokens, the chevron is the chat's own icon (mirrored in RTL), the panel's inset is a spacing step
 * instead of a `calc()` arbitrary value, and `pending` reads the disabled ink instead of an opacity. The steps of a
 * run (tool calls, reasoning, a sub-agent's work) as one-line entries that open into details. Internal to the
 * package.
 */
import type { ComponentProps, ReactNode } from "react";
import { Button as ButtonPrimitive, type ButtonProps } from "react-aria-components";
import { Icon } from "../components/icons";
import { cn } from "./cn";
import { Collapsible, CollapsibleContent } from "./collapsible";

/** The list of steps. */
export function Trace({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="trace" className={cn("wa:flex wa:w-full wa:min-w-0 wa:flex-col wa:gap-md", className)} {...props} />;
}

/** A step's state, which colors its line: running (shimmering title), error, or pending. Leave it out when done. */
export type TraceStatus = "running" | "error" | "pending";

/** Props of `TraceLine`. */
export type TraceLineProps = ComponentProps<"span"> & {
  /** The step's state. */
  status?: TraceStatus;
};

/** One step's line: an icon, a title and a description. */
export function TraceLine({ className, status, ...props }: TraceLineProps) {
  return (
    <span
      data-slot="trace-line"
      data-status={status}
      className={cn(
        "wa:flex wa:w-fit wa:max-w-full wa:min-w-0 wa:items-center wa:gap-sm wa:text-small wa:text-muted-foreground wa:transition-colors wa:data-[status=error]:text-destructive wa:data-[status=pending]:text-disabled-subtle-foreground wa:data-[status=running]:*:data-[slot=trace-title]:shimmer",
        className,
      )}
      {...props}
    />
  );
}

/** A step's icon, hidden from assistive technology. */
export function TraceIcon({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-icon"
      aria-hidden="true"
      className={cn(
        "wa:flex wa:size-4 wa:shrink-0 wa:items-center wa:justify-center wa:[&_svg]:pointer-events-none wa:[&_svg]:size-full",
        className,
      )}
      {...props}
    />
  );
}

/** A step's title (one line, cut with an ellipsis); shimmers while running, still under reduced motion. */
export function TraceTitle({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="trace-title" className={cn("wa:min-w-0 wa:truncate wa:motion-reduce:shimmer-none", className)} {...props} />;
}

/** A step's secondary text (a duration, a count), in tabular figures. */
export function TraceDescription({ className, ...props }: ComponentProps<"span">) {
  return (
    <span data-slot="trace-description" className={cn("wa:shrink-0 wa:text-muted-foreground wa:tabular-nums", className)} {...props} />
  );
}

/** Props of `TraceCollapsible`: the `Collapsible`'s, with a string `className`. */
export type TraceCollapsibleProps = Omit<ComponentProps<typeof Collapsible>, "className"> & {
  /** Extra classes. */
  className?: string;
};

/** A step that opens into its details. */
export function TraceCollapsible({ className, ...props }: TraceCollapsibleProps) {
  return <Collapsible data-slot="trace-collapsible" className={cn("wa:flex wa:w-full wa:min-w-0 wa:flex-col", className)} {...props} />;
}

/** Props of `TraceCollapsibleTrigger`. */
export type TraceCollapsibleTriggerProps = Omit<ButtonProps, "className" | "children" | "slot"> & {
  /** Extra classes. */
  className?: string;
  /** The step's line (`TraceLine`). */
  children?: ReactNode;
};

/** The step's line as the button that opens it, with a chevron that turns when open. */
export function TraceCollapsibleTrigger({ className, children, ...props }: TraceCollapsibleTriggerProps) {
  return (
    <ButtonPrimitive
      slot="trigger"
      {...props}
      data-slot="trace-collapsible-trigger"
      className={cn(
        "wa:group/trace-collapsible-trigger wa:flex wa:w-fit wa:max-w-full wa:min-w-0 wa:cursor-pointer wa:items-center wa:gap-xs wa:rounded-control wa:text-start wa:text-muted-foreground wa:transition-colors wa:outline-none wa:data-hovered:text-foreground wa:data-focus-visible:focus-ring",
        className,
      )}
    >
      {children}
      <TraceIcon className="wa:transition wa:[@media(hover:hover)]:opacity-0 wa:group-data-hovered/trace-collapsible-trigger:opacity-100 wa:group-data-focus-visible/trace-collapsible-trigger:opacity-100 wa:group-aria-expanded/trace-collapsible-trigger:opacity-100 wa:group-aria-expanded/trace-collapsible-trigger:rotate-90 wa:rtl:group-aria-expanded/trace-collapsible-trigger:-rotate-90">
        <Icon name="chevronRight" />
      </TraceIcon>
    </ButtonPrimitive>
  );
}

/** Props of `TraceCollapsibleContent`. */
export type TraceCollapsibleContentProps = Omit<ComponentProps<typeof CollapsibleContent>, "className" | "children"> & {
  /** Extra classes for the inner box. */
  className?: string;
  /** The step's details. */
  children?: ReactNode;
};

/** The step's details, indented under a rule on the start side. */
export function TraceCollapsibleContent({ className, children, ...props }: TraceCollapsibleContentProps) {
  return (
    <CollapsibleContent
      data-slot="trace-collapsible-content"
      className="wa:h-(--disclosure-panel-height) wa:min-w-0 wa:overflow-clip wa:transition-all wa:motion-reduce:transition-none"
      {...props}
    >
      <div
        data-slot="trace-collapsible-content-inner"
        className={cn(
          "wa:ms-md wa:mt-xs wa:mb-xs wa:min-w-0 wa:border-s wa:border-border wa:ps-xl wa:pe-xs wa:leading-normal wa:wrap-break-word wa:text-muted-foreground",
          className,
        )}
      >
        {children}
      </div>
    </CollapsibleContent>
  );
}
