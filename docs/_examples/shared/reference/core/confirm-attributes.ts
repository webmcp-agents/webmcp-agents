import {
  CONFIRM_ATTR,
  DECLINE_ATTR,
  onAgentEvent,
  UI_HOST_ATTR,
} from "@webmcp-agents/core";

// A panel of your own beside the page (inside library UI).
const panel = document.createElement("div");
panel.setAttribute(UI_HOST_ATTR, "my-panel");
document.body.append(panel);

// Offer Confirm and Decline while a gated tool waits.
// No click handler: core listens for the person's own click.
onAgentEvent((e) => {
  if (e.type === "park" && e.confirm) {
    const yes = document.createElement("button");
    yes.type = "button";
    yes.textContent = "Confirm";
    yes.setAttribute(CONFIRM_ATTR, e.tool);
    const no = document.createElement("button");
    no.type = "button";
    no.textContent = "Decline";
    no.setAttribute(DECLINE_ATTR, e.tool);
    panel.replaceChildren(yes, no);
  } else if (
    e.type === "result" ||
    e.type === "error" ||
    e.type === "cancel"
  ) {
    panel.replaceChildren();
  }
});
