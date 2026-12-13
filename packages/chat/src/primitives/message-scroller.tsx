/**
 * Message scroller: shadcn's aria-nova `message-scroller` (shadcn@4.24.1, 2026-12-13, MIT) on `@shadcn/react`'s
 * `MessageScroller` (inlined into dist, design D2), edited for the chat (design D1): `wa:` classes; the scrollbar
 * plugin utilities and cubic-bezier arbitrary values were dropped (the chat's own easing token instead); the jump
 * button's icon is the chat's own and its label a prop (localized). It keeps the newest message in view while the
 * person is at the bottom and stops following when they scroll up. `@shadcn/react` lists React 19 as its peer; the
 * chat supports React 18 too, see notes/foundation.md. Internal to the package.
 */
import type { ComponentProps } from "react";
import {
  MessageScroller as MessageScrollerPrimitive,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "@shadcn/react/message-scroller";
import { Icon } from "../components/icons";
import { buttonVariants } from "./button";
import { cn } from "./cn";
import { SR_ONLY_CLASS } from "./sr-only";

/** The scroller's state provider, when something outside `MessageScroller` needs it (a jump button elsewhere). */
export function MessageScrollerProvider(props: ComponentProps<typeof MessageScrollerPrimitive.Provider>) {
  return <MessageScrollerPrimitive.Provider {...props} />;
}

/** The scroller's frame. */
export function MessageScroller({ className, ...props }: ComponentProps<typeof MessageScrollerPrimitive.Root>) {
  return (
    <MessageScrollerPrimitive.Root
      data-slot="message-scroller"
      className={cn("wa:group/message-scroller wa:relative wa:flex wa:size-full wa:min-h-0 wa:flex-col wa:overflow-hidden", className)}
      {...props}
    />
  );
}

/** The scrolling viewport, with a faded bottom edge. */
export function MessageScrollerViewport({ className, ...props }: ComponentProps<typeof MessageScrollerPrimitive.Viewport>) {
  return (
    <MessageScrollerPrimitive.Viewport
      data-slot="message-scroller-viewport"
      className={cn(
        "wa:size-full wa:min-h-0 wa:min-w-0 wa:scroll-fade-b wa:overflow-y-auto wa:overscroll-contain wa:data-pending-scroll:invisible",
        className,
      )}
      {...props}
    />
  );
}

/** The column of messages. */
export function MessageScrollerContent({ className, ...props }: ComponentProps<typeof MessageScrollerPrimitive.Content>) {
  return (
    <MessageScrollerPrimitive.Content
      data-slot="message-scroller-content"
      className={cn("wa:flex wa:h-max wa:min-h-full wa:flex-col wa:gap-3", className)}
      {...props}
    />
  );
}

/** One message; `scrollAnchor` on the turn the view should stay pinned to. */
export function MessageScrollerItem({ className, scrollAnchor = false, ...props }: ComponentProps<typeof MessageScrollerPrimitive.Item>) {
  return (
    <MessageScrollerPrimitive.Item
      data-slot="message-scroller-item"
      scrollAnchor={scrollAnchor}
      className={cn("wa:min-w-0 wa:shrink-0", className)}
      {...props}
    />
  );
}

/** Props of `MessageScrollerButton`. */
export type MessageScrollerButtonProps = Omit<ComponentProps<typeof MessageScrollerPrimitive.Button>, "children"> & {
  /** The button's name (`messages.conversation.jumpToLatest`). */
  label: string;
};

/** The "jump to latest" button, shown only while the person has scrolled away from the end. */
export function MessageScrollerButton({ direction = "end", className, label, ...props }: MessageScrollerButtonProps) {
  return (
    <MessageScrollerPrimitive.Button
      data-slot="message-scroller-button"
      data-direction={direction}
      direction={direction}
      className={cn(
        buttonVariants({ variant: "outline", size: "icon-sm" }),
        "wa:absolute wa:start-1/2 wa:-translate-x-1/2 wa:rounded-full wa:shadow-chip wa:transition-[translate,scale,opacity] wa:ease-chat wa:rtl:translate-x-1/2 wa:data-[active=false]:pointer-events-none wa:data-[active=false]:scale-95 wa:data-[active=false]:opacity-0 wa:data-[active=true]:scale-100 wa:data-[active=true]:opacity-100 wa:data-[direction=end]:bottom-3 wa:data-[direction=start]:top-3 wa:data-[direction=start]:[&_svg]:rotate-180 wa:motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      <Icon name="down" />
      <span className={SR_ONLY_CLASS}>{label}</span>
    </MessageScrollerPrimitive.Button>
  );
}

export { useMessageScroller, useMessageScrollerScrollable, useMessageScrollerVisibility };
