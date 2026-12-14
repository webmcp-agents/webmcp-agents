import { defineWebAgent } from "@webmcp-agents/chat/agent";

// The agents, in a package the web app and the backend both import:
// plain data, so the page and the server read the same list.
export const shopper = defineWebAgent({
  id: "shopper",
  instructions: [
    "You help people shop at Field Store.",
    "Check stock with check_stock before you suggest a product.",
  ],
  tools: ["search_products", "add_to_cart", "check_stock"],
});

export const agents = [shopper];
