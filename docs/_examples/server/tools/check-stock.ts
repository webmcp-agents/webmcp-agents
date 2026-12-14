import { defineServerTool } from "@webmcp-agents/chat/server";
import { z } from "zod";

import { inventory } from "./backend";

// Reads only, and the count is public: no confirm, no user.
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
  execute: async ({ slug }) => ({
    slug,
    count: await inventory.count(slug),
  }),
  display: (out) => `${out.count} in stock`,
});
