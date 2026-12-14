/**
 * `check_stock`: a tool that runs on the server (api/agents/[...path].ts registers it; `shopper` lists it by id), kept
 * out of src/ so no browser bundle can import it. It reads the catalogue (src/data) where the page cannot change it,
 * and the chat shows only its `display` line.
 */
import { defineServerTool } from "@webmcp-agents/chat/server";
import { z } from "zod";
import { findProduct } from "../src/data/catalog.ts";

export const checkStock = defineServerTool({
  id: "check_stock",
  title: "Check stock",
  description:
    "Checks how many of one product are in stock, from the store's own inventory. Use it when the user asks whether something is available or how many are left; it needs the product's slug (search_products or browse_category give it). Answers the count, then add_to_cart can follow on the product's page.",
  inputSchema: z.object({
    slug: z.string().min(1).max(80).describe('The product\'s slug from search_products or browse_category, e.g. "ocean-tee".'),
  }),
  execute: ({ slug }) => {
    const product = findProduct(slug);
    if (!product) throw new Error(`Unknown product "${slug}". Try search_products to find the right one.`);
    return { slug: product.slug, name: product.name, stock: product.stock, inStock: product.stock > 0 };
  },
  display: (out) => (out.inStock ? `${out.name}: ${out.stock} in stock` : `${out.name}: sold out`),
});
