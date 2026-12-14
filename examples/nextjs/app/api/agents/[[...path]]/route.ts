/**
 * The store's agent server: one route for everything the page's agents need from the backend, at /api/agents.
 * `GET /api/agents` is the manifest and starts the visitor's session (a signed, httpOnly cookie every POST carries);
 * `POST /api/agents/chat`, `/transcribe`, `/speech`, `/realtime` and `/telemetry` are the features. The keys and the
 * models come from the server env; the page sends only the agent's id, and each agent's `tools` list is what the model
 * may call. The store's skills (skills/<name>/SKILL.md) are read once, when the route loads; next.config.ts traces the
 * folder into the function, so a deployment has the files too.
 */
import { createWebMCPAgentServer, skillsFrom, type ServerModelSpec } from "@webmcp-agents/chat/server";
import { experimental_taintUniqueValue as taintUniqueValue } from "react";
import { observability } from "@/lib/observability";
import { shopper } from "@/webmcp-agents/agents";

const env = process.env;
const num = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Cloudflare Turnstile's check of the page's token (app code: the library names no vendor). */
async function verifyTurnstile(token: string, req: Request, secret: string): Promise<boolean> {
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) body.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  return res.ok && ((await res.json()) as { success?: boolean }).success === true;
}

const turnstileSecret = env.TURNSTILE_SECRET_KEY;

export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  // Sonnet with a 4096-token cap per step keeps a public demo's cost down; WEB_AGENTS_MODEL ("<provider>/<model>") and
  // WEB_AGENTS_MAX_OUTPUT_TOKENS override them
  models: { default: demoModel() },
  agents: [shopper],
  // the folder at the app's root: Next runs the route with the app folder as its working directory
  skills: skillsFrom(`${process.cwd()}/skills`),
  // dictation and voice mode; each model comes from WEB_AGENTS_{TRANSCRIPTION,SPEECH,REALTIME}_MODEL
  voice: { transcription: true, speech: true, realtime: true },
  // with a Turnstile secret, a new session needs the token the page sends (the provider's `challenge` in app/providers.tsx)
  session: turnstileSecret
    ? {
        challenge: {
          public: { provider: "turnstile", siteKey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY },
          verify: (token, req) => verifyTurnstile(token, req, turnstileSecret),
        },
      }
    : undefined,
  // each model step is one request: a 6-step turn is 7, so the per-minute limit fits a few turns
  limits: {
    origin: "same",
    perMinute: num(env.RATE_LIMIT_PER_MINUTE, 30),
    perDay: num(env.RATE_LIMIT_PER_DAY, 300),
    perSession: num(env.RATE_LIMIT_PER_SESSION, 150),
    daily: num(env.RATE_LIMIT_GLOBAL_DAILY, 3000),
  },
  // off unless OTEL_* is set; serves the page's spans (<ObserveAgents> in app/providers.tsx) at /api/agents/telemetry
  telemetry: observability,
  // every key the server reads (and the session secret): React refuses to serialize these exact strings to a client
  // component for the life of `process`
  onSecret: (value) => taintUniqueValue("The API key never leaves the server. Call /api/agents instead.", process, value),
});

/** The demo's one model: `WEB_AGENTS_MODEL` (`"<provider>/<model>"`), else Claude Sonnet, capped per step. */
function demoModel(): ServerModelSpec {
  const id = process.env.WEB_AGENTS_MODEL?.trim() || "anthropic/claude-sonnet-5-5";
  const slash = id.indexOf("/");
  const cap = Number(process.env.WEB_AGENTS_MAX_OUTPUT_TOKENS);
  return {
    provider: id.slice(0, slash),
    model: id.slice(slash + 1),
    maxOutputTokens: Number.isInteger(cap) && cap > 0 ? cap : 4096,
  } as ServerModelSpec;
}
