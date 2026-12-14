import { defineServerTool } from "@webmcp-agents/chat/server";
import { getRelkit } from "relkit";
import { z } from "zod";

// A server tool that calls the backend's own function, with the
// model's input: the function checks it, as for any caller.
export const checkStock = defineServerTool({
  id: "check_stock",
  title: "Check stock",
  description:
    "Checks how many of one product are in stock. Use it when the " +
    "user asks whether something is available. Needs the product's " +
    "slug from search_products. add_to_cart can follow.",
  inputSchema: z.object({
    slug: z.string().describe('The product\'s slug, e.g. "ocean-tee".'),
  }),
  execute: ({ slug }) =>
    getRelkit().functions.inventory.getStock({ slug }),
  display: (stock) => `${stock.count} in stock`,
});
