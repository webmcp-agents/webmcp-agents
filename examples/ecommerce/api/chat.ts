// /api/chat on Vercel: the chat handler behind origin, rate-limit and budget guards (see docs/more/deploy.md).
import { skillsFrom } from "@webmcp-agents/chat/server";
import { createVercelChatRoute } from "@webmcp-agents/vercel-api";
import { shopper } from "../src/webmcp-agents/agents";
import { allowedTools } from "../src/webmcp-agents/tools";

export const { GET, POST, OPTIONS } = createVercelChatRoute({
  app: "ecommerce",
  agents: [shopper],
  tools: allowedTools,
  // skills/<name>/SKILL.md, read once when the function loads; vercel.json's `includeFiles` ships the folder with it
  skills: skillsFrom(new URL("../skills/", import.meta.url)),
});
