/**
 * The props a chat spreads on its Confirm and Decline buttons for a call parked on core's confirm gate. They carry no
 * handler: core itself listens for the person's trusted click on a button with these markers inside library UI
 * (`[data-web-agents-ui]`), so nothing here, and nothing a page script can call, confirms on the person's behalf.
 */
import { CONFIRM_ATTR, DECLINE_ATTR } from "@webmcp-agents/core";
import { toolLabel } from "../lib/tool-step";
import type { Translate } from "../customize/types";
import type { AgentPart } from "@webmcp-agents/core/internal";

/** Spread on your Confirm button. Its trusted click continues the waiting call, as a click on the page control does. */
export interface ConfirmProps {
  type: "button";
  /** The waiting tool's id: core accepts a click only on a marker that names the tool it is waiting for. */
  "data-web-agents-confirm": string;
  /** `tool.confirmLabel`: the action, the tool and what the person is confirming. */
  "aria-label": string;
}

/** Spread on your Decline button. Its trusted click ends the call with `Error [cancelled]`, and the tool does not run. */
export interface DeclineProps {
  type: "button";
  /** The waiting tool's id. */
  "data-web-agents-decline": string;
  /** `tool.declineLabel`. */
  "aria-label": string;
}

/** Both props, for a call parked on the confirm gate. */
export interface ConfirmControls {
  confirmProps: ConfirmProps;
  declineProps: DeclineProps;
}

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/**
 * The props for `part`'s buttons, or undefined when it cannot be answered in the chat: not waiting, waiting on
 * something only the page can take (`waitingForUser`, a paused declarative form), or answered already.
 */
export function confirmControls(part: ToolPart, t: Translate): ConfirmControls | undefined {
  if (part.state !== "awaiting-confirmation" || !part.confirm) return undefined;
  const values = { tool: toolLabel(part.name), prompt: part.prompt ?? t("tool.confirmOnPage") };
  return {
    confirmProps: { type: "button", [CONFIRM_ATTR]: part.name, "aria-label": t("tool.confirmLabel", values) } as ConfirmProps,
    declineProps: { type: "button", [DECLINE_ATTR]: part.name, "aria-label": t("tool.declineLabel", values) } as DeclineProps,
  };
}
