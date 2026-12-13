/**
 * Message: shadcn's aria-nova `message` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): `wa:`
 * classes on the chat's spacing and type tokens. The layout of one turn: its content (bubbles, steps, cards),
 * mirrored for the person's own turns with `align="end"`; shadcn's group, avatar, header and footer were dropped
 * (unused). Internal to the
 * package.
 */
import type { ComponentProps } from "react";
import { cn } from "./cn";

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
        "wa:group/message wa:relative wa:flex wa:w-full wa:min-w-0 wa:gap-md wa:text-sm wa:data-[align=end]:flex-row-reverse",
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
        "wa:flex wa:w-full wa:min-w-0 wa:flex-col wa:gap-md wa:wrap-break-word wa:group-data-[align=end]/message:items-end",
        className,
      )}
      {...props}
    />
  );
}
