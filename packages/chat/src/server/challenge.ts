/**
 * Sessions on the agent server (`createWebMCPAgentServer({ session })`): today's signed cookie (`session.ts`), on by
 * default, scoped to the server's base path, with a secret that production must set, and an optional challenge that
 * names no vendor: the manifest carries its public part, the page answers it with a token in the
 * `x-web-agents-challenge` header of its manifest request, and the app's `verify` decides.
 */
import type { Redactor } from "@webmcp-agents/core/redact";
import { CHALLENGE_HEADER } from "../shared";
import { createSessionKeeper, type SessionKeeper } from "./session";

export { CHALLENGE_HEADER };

/** The env variable the session secret comes from. */
export const SESSION_SECRET_ENV = "WEB_AGENTS_SESSION_SECRET";

/**
 * A bot check that gates new sessions, written in app code: `public` goes to the browser in the manifest (a site key),
 * and `verify` checks the token the browser sends back. No vendor is named by the library.
 *
 * @example
 * challenge: {
 *   public: { siteKey: process.env.CHALLENGE_SITE_KEY },
 *   verify: async (token, req) => (await checkWithMyProvider(token, req)).success,
 * }
 */
export interface SessionChallenge {
  /** Sent to the browser in the manifest's `session.challenge`: only what the page needs to produce a token. */
  public: Readonly<Record<string, unknown>>;
  /** True to start a session for this token. Never called without a token (no header: no session). */
  verify(token: string, req: Request): boolean | Promise<boolean>;
}

/** What `session` takes (`false` turns sessions off). */
export interface AgentServerSessionOptions {
  /**
   * The HMAC key, at least 32 characters, shared by every instance. Default: `WEB_AGENTS_SESSION_SECRET` from `env`.
   * Without one the server throws at start-up in production (`NODE_ENV=production`); in development it uses a random
   * key for the process and says so once (sessions reset on restart).
   */
  secret?: string;
  /** Seconds a session lives without a request. Default 1800 (30 minutes). */
  ttl?: number;
  /** Seconds after which a session is no longer extended. Default 86400 (a day). */
  maxAge?: number;
  /** The cookie's name. Default `"web_agents_session"`. */
  cookie?: string;
  /** A bot check gating new sessions. Default none: every manifest `GET` starts one. */
  challenge?: SessionChallenge;
}

/** True when the server runs in production: from `NODE_ENV` only, never a hosting platform's variables. */
export const isProduction = (env: Record<string, string | undefined>): boolean =>
  (env.NODE_ENV ?? (typeof process === "undefined" ? undefined : process.env?.NODE_ENV)) === "production";

/**
 * True while a framework builds the app rather than runs it: a production build evaluates route modules to collect
 * their configuration (Next.js sets `NEXT_PHASE` to `phase-production-build` then), with no runtime secrets set. The
 * server is not starting, so the secret check waits for the real start.
 */
export const isBuildPhase = (env: Record<string, string | undefined>): boolean =>
  (env.NEXT_PHASE ?? (typeof process === "undefined" ? undefined : process.env?.NEXT_PHASE)) === "phase-production-build";

/**
 * The server's session keeper, or undefined with `session: false`. Throws in production without a secret, naming
 * `WEB_AGENTS_SESSION_SECRET`; logs one line in development when it falls back to a random key.
 */
export function createServerSessions(
  options: false | AgentServerSessionOptions | undefined,
  env: Record<string, string | undefined>,
  basePathOf: (req: Request) => string,
  log: (line: string) => void,
  redactor?: Redactor,
): SessionKeeper | undefined {
  if (options === false) return undefined;
  const opts = options ?? {};
  if (
    opts.challenge &&
    (typeof opts.challenge.verify !== "function" || typeof opts.challenge.public !== "object" || !opts.challenge.public)
  ) {
    throw new TypeError("[webmcp-agents] session.challenge needs { public: { … }, verify(token, req) }.");
  }
  const secret = opts.secret ?? env[SESSION_SECRET_ENV];
  if (!secret) {
    if (isProduction(env) && !isBuildPhase(env)) {
      throw new Error(
        `[webmcp-agents] Set ${SESSION_SECRET_ENV} (32+ characters, the same on every instance): sessions are on, and production needs a secret.`,
      );
    }
    log(`No ${SESSION_SECRET_ENV}: sessions use a random key for this process and reset when the server restarts.`);
  }
  const challenge = opts.challenge;
  return createSessionKeeper(
    {
      ...(secret !== undefined && { secret }),
      ttl: opts.ttl,
      maxAge: opts.maxAge,
      cookie: opts.cookie,
      ...(challenge && {
        verify: async (req: Request) => {
          const token = req.headers.get(CHALLENGE_HEADER)?.trim();
          return !!token && (await challenge.verify(token, req)) === true;
        },
      }),
    },
    // the secret was read here already: an empty env keeps the keeper from reading it again
    {},
    redactor,
    basePathOf,
  );
}
