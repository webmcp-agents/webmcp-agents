import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../../shared/agents";
import { store } from "./limit-store";
import { verifyToken } from "./verify-token";

export const server = createWebMCPAgentServer({
  agents,

  // On by default; the secret is WEB_AGENTS_SESSION_SECRET.
  session: {
    ttl: 30 * 60,
    maxAge: 24 * 60 * 60,
    // A new session needs a token from your bot check.
    challenge: {
      public: { siteKey: process.env.CHALLENGE_SITE_KEY },
      verify: (token, req) => verifyToken(token, req),
    },
  },

  limits: {
    origin: "same",
    perMinute: 30,
    perDay: 300,
    perSession: 150,
    daily: 3000,
    store,
  },
});
