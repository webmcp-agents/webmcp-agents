import type { ReactNode } from "react";
import type { ChatUICall } from "../ui/types";

/** What `useUICall` returns: the frame's attributes and the component's own rendering. */
export interface UICallState {
  /** For the frame: its state (`waiting`, `answered`, `dismissed`, `shown`) and which component it is (the id). */
  attrs: { "data-state": ChatUICall["state"]; "data-component": string };
  /** The catalog component's rendering of the call, the frame's children. */
  body: ReactNode;
}

/**
 * One catalog call in the conversation (`ui`): the frame's attributes and the component's rendering, so `UICall.tsx`
 * stays markup (design D7). Holds no state: the call's answer lives in the session.
 */
export function useUICall(call: ChatUICall): UICallState {
  return {
    attrs: { "data-state": call.state, "data-component": call.name },
    body: call.component.render(call),
  };
}
