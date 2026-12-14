/**
 * The store's agent server: one file for everything the page's agents need from the backend, mounted at /api/agents
 * (a Vercel catch-all function in production, `webMCPAgents({ entry })` in vite.config.ts during `vite dev`).
 * `GET /api/agents` is the manifest and starts the visitor's session; `POST /api/agents/chat`, `/transcribe`,
 * `/speech`, `/realtime` and `/telemetry` are the features. Keys come from the server env; the page sends only the
 * agent's id, and each agent's `tools` list is what the model may call.
 */
import { createWebMCPAgentServer, skillsFrom, type ServerModelSpec } from "@webmcp-agents/chat/server";
import { defineObservability } from "@webmcp-agents/telemetry/server";
import { shopper } from "../../src/webmcp-agents/agents.ts";
import { checkStock } from "../../server/check-stock.ts";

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

const server = createWebMCPAgentServer({
  // Sonnet with a 4096-token cap per step keeps a public demo's cost down; WEB_AGENTS_MODEL ("<provider>/<model>") and
  // WEB_AGENTS_MAX_OUTPUT_TOKENS override them
  models: { default: demoModel() },
  agents: [shopper],
  tools: [checkStock],
  // skills/<name>/SKILL.md, read once when the function loads; vercel.json's `includeFiles` ships the folder with it
  skills: skillsFrom(new URL("../../skills/", import.meta.url)),
  // dictation, read-aloud and voice mode; each model comes from WEB_AGENTS_{TRANSCRIPTION,SPEECH,REALTIME}_MODEL
  voice: { transcription: true, speech: true, realtime: true },
  // with a Turnstile secret, a new session needs the token the page sends (the provider's `challenge` in src/root.tsx)
  session: turnstileSecret
    ? {
        challenge: {
          public: { provider: "turnstile", siteKey: env.VITE_TURNSTILE_SITE_KEY },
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
  // off unless OTEL_* is set; serves the page's spans at /api/agents/telemetry too
  telemetry: defineObservability({ serviceName: "field-store" }),
});

export default server;
export const { GET, POST, OPTIONS } = server;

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
