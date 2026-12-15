import { defineWebAgent } from "@webmcp-agents/core/agent";

// Server tools go in `tools` by id, beside the page's tools. The
// browser never sees their code: only these names.
export const support = defineWebAgent({
  id: "support",
  instructions: [
    "You help people with their Field Store orders.",
    "Check stock with check_stock before you suggest a product.",
    "Refund an order only when the person asks for it.",
  ],
  tools: ["get_cart", "check_stock", "refund_order"],
});
