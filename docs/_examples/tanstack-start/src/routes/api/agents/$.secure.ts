import { createFileRoute } from "@tanstack/react-router";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";
import { verifyTurnstile } from "@/lib/verify-turnstile";

// The agent server, locked down. Keys, WEB_AGENTS_SESSION_SECRET and
// the Turnstile keys come from process.env, on the server.
const secret = process.env.TURNSTILE_SECRET_KEY;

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
          public: { siteKey: process.env.TURNSTILE_SITE_KEY },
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
});

export const Route = createFileRoute("/api/agents/$")({
  server: {
    handlers: {
      GET: ({ request }) => server.fetch(request),
      POST: ({ request }) => server.fetch(request),
      OPTIONS: ({ request }) => server.fetch(request),
    },
  },
});
