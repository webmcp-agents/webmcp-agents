import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { verifyTurnstile } from "../shared/lib/verify-turnstile";
import { agents } from "../shared/agents";

const secret = process.env.TURNSTILE_SECRET_KEY;

export const server = createWebMCPAgentServer({
  agents,
  // Only with the secret set: the same file works before Turnstile
  // is set up. `public` reaches the page in the manifest.
  session: secret
    ? {
        challenge: {
          public: { siteKey: process.env.TURNSTILE_SITE_KEY },
          verify: (token, req) => verifyTurnstile(token, req, secret),
        },
      }
    : undefined,
});
