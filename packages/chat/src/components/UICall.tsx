import { slotProps, useChatContext, usePart } from "../customize/context";
import { useUICall } from "../hooks/use-uicall";
import { cn } from "../primitives/cn";
import type { ChatUICall } from "../ui/types";

/**
 * One catalog call in the conversation (`ui`): the component's own rendering, in a `uiComponent` part that says its
 * state (`data-state`: waiting, answered, dismissed, shown) and which component it is (`data-component`, the id).
 * `components.UIComponent` replaces the frame; its `children` are the component's rendering.
 */
export function UICall({ call }: { call: ChatUICall }) {
  const ctx = useChatContext();
  const part = usePart();
  const { attrs, body } = useUICall(call);
  const frame = part("uiComponent", "wa-chat__ui");
  const Custom = ctx.components.UIComponent;
  if (Custom) {
    const props = slotProps(ctx, "uiComponent", "wa-chat__ui", body);
    return <Custom {...props} partProps={{ ...props.partProps, ...attrs }} call={call} />;
  }
  return (
    <div {...frame} {...attrs} className={cn("wa:w-full wa:min-w-0", frame.className)}>
      {body}
    </div>
  );
}
