/**
 * Message: shadcn's aria-nova `message` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:`
 * classes on the chat's spacing and type tokens. The layout of one turn: an optional avatar, a header, the content
 * (bubbles, steps, cards) and a footer, mirrored for the person's own turns with `align="end"`. Internal to the
 * package.
 */
import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Consecutive messages from the same side, stacked. */
export function MessageGroup({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="message-group" className={cn("wa:flex wa:min-w-0 wa:flex-col wa:gap-2", className)} {...props} />;
}

/** Props of `Message`. */
export type MessageProps = ComponentProps<"div"> & {
  /** Which side the turn sits on: `"start"` (the assistant, default) or `"end"` (the person). Logical, so RTL mirrors. */
  align?: "start" | "end";
};

/** One turn. */
export function Message({ className, align = "start", ...props }: MessageProps) {
  return (
    <div
      data-slot="message"
      data-align={align}
      className={cn(
        "wa:group/message wa:relative wa:flex wa:w-full wa:min-w-0 wa:gap-2 wa:text-sm wa:data-[align=end]:flex-row-reverse",
        className,
      )}
      {...props}
    />
  );
}

/** The avatar beside a turn. */
export function MessageAvatar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="message-avatar"
      className={cn(
        "wa:flex wa:size-control-md wa:shrink-0 wa:items-center wa:justify-center wa:self-end wa:overflow-hidden wa:rounded-full wa:bg-muted",
        className,
      )}
      {...props}
    />
  );
}

/** The turn's content column; on an end-aligned turn its children sit at the end. */
export function MessageContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="message-content"
      className={cn(
        "wa:flex wa:w-full wa:min-w-0 wa:flex-col wa:gap-2 wa:wrap-break-word wa:group-data-[align=end]/message:items-end",
        className,
      )}
      {...props}
    />
  );
}

/** A small line above the content (a name, a time). */
export function MessageHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="message-header"
      className={cn(
        "wa:flex wa:max-w-full wa:min-w-0 wa:items-center wa:px-3 wa:text-xs wa:font-medium wa:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** A small line under the content (actions, read-aloud). */
export function MessageFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="message-footer"
      className={cn(
        "wa:flex wa:max-w-full wa:min-w-0 wa:items-center wa:gap-1 wa:text-xs wa:font-medium wa:text-muted-foreground wa:group-data-[align=end]/message:justify-end",
        className,
      )}
      {...props}
    />
  );
}
