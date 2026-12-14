import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../shared/agents";

const VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const secret = process.env.TURNSTILE_SECRET_KEY;

// Cloudflare checks the token the page sent with the secret key.
async function verifyTurnstile(token: string, req: Request) {
  const body = new FormData();
  body.set("secret", secret ?? "");
  body.set("response", token);
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) body.set("remoteip", ip);
  const res = await fetch(VERIFY_URL, { method: "POST", body });
  const answer = (await res.json()) as { success?: boolean };
  return res.ok && answer.success === true;
}

export const server = createWebMCPAgentServer({
  agents,
  // Only with the secret set: the same file works before Turnstile
  // is set up. `public` reaches the page in the manifest.
  session: secret
    ? {
        challenge: {
          public: { siteKey: process.env.TURNSTILE_SITE_KEY },
          verify: verifyTurnstile,
        },
      }
    : undefined,
});
