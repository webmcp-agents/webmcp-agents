/**
 * /api/chat: the chat handler behind origin, rate-limit and budget guards (the same route the Vite examples deploy).
 * The key and the model come from the server env; the page sends only the agent's id. The page's first GET starts a
 * chat session (a random, signed, httpOnly cookie) that every POST must carry; only the allowed tools reach the model.
 * The store's skills (skills/<name>/SKILL.md) are read once, when the route loads: the model sees their names and
 * descriptions and loads one with `load_skill` when a question needs it. next.config.ts traces the folder into the
 * function, so a deployment has the files too.
 */
import { skillsFrom } from "@webmcp-agents/chat/server";
import { createVercelChatRoute } from "@webmcp-agents/vercel-api";
import { shopper } from "@/webmcp-agents/agents";
import { allowedTools } from "@/webmcp-agents/tools";
import { env } from "@/lib/env.server";
import { observability } from "@/lib/observability";

export const { GET, POST, OPTIONS } = createVercelChatRoute({
  app: "nextjs",
  agents: [shopper],
  tools: allowedTools,
  // the folder at the app's root: Next runs the route with the app folder as its working directory
  skills: skillsFrom(`${process.cwd()}/skills`),
  model: env.model,
  // off unless OTEL_* is set; the same layer relays the page's spans (app/api/telemetry/route.ts)
  observability,
});
