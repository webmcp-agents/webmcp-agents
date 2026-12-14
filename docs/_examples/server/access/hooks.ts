import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../../shared/agents";

const blocked = new Set(["203.0.113.7"]);
const spent = new Map<string, number>();

export const server = createWebMCPAgentServer({
  agents,

  // Every request, before the session check: any rule of your own.
  guard: (req) => {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0];
    if (ip && blocked.has(ip.trim())) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
  },

  // Right before a paid provider call: a budget per feature.
  before: (_req, { feature, session }) => {
    if (feature !== "speech" || !session) return;
    const count = (spent.get(session) ?? 0) + 1;
    spent.set(session, count);
    if (count > 50) {
      return Response.json({ error: "rate_limited" }, { status: 429 });
    }
  },
});
