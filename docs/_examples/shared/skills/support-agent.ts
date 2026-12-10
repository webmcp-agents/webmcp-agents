import { defineWebAgent } from "@webmcp-agents/chat/agent";

// Names only: the skills live on the server. The handler checks each
// name when it is created.
export const support = defineWebAgent({
  id: "support",
  instructions: "You answer questions about orders, returns and sizes.",
  tools: ["go_to", "list_orders", "track_order"],
  skills: ["returns-policy"],
});
