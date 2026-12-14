import type { APIRoute } from "astro";
import { getSecret } from "astro:env/server";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";
import { verifyTurnstile } from "@/lib/verify-turnstile";

export const prerender = false;

// getSecret reads .env.local in development and the server's
// environment in production.
const secret = getSecret("TURNSTILE_SECRET_KEY");

const server = createWebMCPAgentServer({
  // A request must name one of them, and each agent's `tools`
  // list is all that reaches the model.
  agents,

  // On by default: the manifest GET starts a session (a signed,
  // httpOnly cookie); a POST without one gets 401. With the
  // Turnstile secret set, a new session needs a solved challenge.
  session: secret
    ? {
        challenge: {
          public: { siteKey: getSecret("TURNSTILE_SITE_KEY") },
          verify: (token, req) => verifyTurnstile(token, req, secret),
        },
      }
    : undefined,

  // Another origin gets 403; past a limit, 429.
  limits: {
    origin: "same",
    perMinute: 30,
    perDay: 300,
    perSession: 150,
    daily: 3000,
  },

  env: {
    ANTHROPIC_API_KEY: getSecret("ANTHROPIC_API_KEY"),
    WEB_AGENTS_MODEL: getSecret("WEB_AGENTS_MODEL"),
    WEB_AGENTS_SESSION_SECRET: getSecret("WEB_AGENTS_SESSION_SECRET"),
  },
});

export const ALL: APIRoute = ({ request }) => server.fetch(request);
