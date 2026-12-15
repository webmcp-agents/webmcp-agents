/**
 * How much the agent server serves (`createWebMCPAgentServer({ limits })`): per visitor, per session and for the whole
 * site, each limit one `store.hit(key, limit, windowMs)` in fixed windows. The store is the app's: the default counts
 * in this process's memory (one server instance), and an app with several instances passes a store over its own
 * database. No store adapter ships here, so the package depends on no database.
 */

/** What `LimitStore.hit` resolves to. */
export interface LimitHit {
  /** True while the key is within its limit for the current window (this hit counted). */
  ok: boolean;
}

/**
 * Where limits count: one method, so any database or key-value store fits in a few lines. `hit` counts one request
 * for `key` in the fixed window of `windowMs` that contains now, and says whether the count is still at most `limit`.
 * A store keys its counter on the key and the window (`${key}:${Math.floor(Date.now() / windowMs)}`) and lets it expire
 * after `windowMs`.
 *
 * Keys are `<limit>:<who>`: `perMinute:<visitor>`, `perDay:<visitor>`, `perSession:<session id>` and `daily:site`, the
 * visitor being the first `X-Forwarded-For` address, else `X-Real-IP`, else `unknown`.
 *
 * @example
 * const store: LimitStore = {
 *   async hit(key, limit, windowMs) {
 *     const count = await db.increment(`${key}:${Math.floor(Date.now() / windowMs)}`, { ttlMs: windowMs });
 *     return { ok: count <= limit };
 *   },
 * };
 */
export interface LimitStore {
  hit(key: string, limit: number, windowMs: number): Promise<LimitHit> | LimitHit;
}

/** What `limits` takes. Every limit is off unless set. */
export interface AgentServerLimits {
  /**
   * `"same"`: a `POST` must carry this server's own `Origin` (a browser always sends it), so a script that sends none,
   * or another site's, gets 403 before any other work. A browser's cross-site request is refused either way.
   */
  origin?: "same";
  /** Requests per visitor per minute (each model step is one request: leave room for a 4–5 step turn). */
  perMinute?: number;
  /** Requests per visitor per day (24 hours, fixed window). */
  perDay?: number;
  /** Requests per session, over the session's life: a long session past it has to start a new one. */
  perSession?: number;
  /** Requests per day across every visitor: the site's budget. */
  daily?: number;
  /**
   * Where the counts live. Default: in memory, per server instance (each serverless instance counts on its own, and a
   * restart resets them). Pass a `LimitStore` over the app's database to count across instances.
   */
  store?: LimitStore;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
/** A session's limit counts over its longest life (a day), in one window. */
const SESSION_WINDOW = DAY;
const MAX_KEYS = 10_000;

/** The visitor a request counts against: the first `X-Forwarded-For` address, else `X-Real-IP`, else `unknown`. */
export function visitorOf(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * The default store: fixed-window counters in this process's memory. The oldest keys go first past 10 000, so a
 * flood of addresses cannot grow it without bound.
 */
export function createMemoryLimitStore(now: () => number = () => Date.now()): LimitStore {
  const counts = new Map<string, { window: number; count: number }>();
  return {
    hit(key, limit, windowMs) {
      const window = Math.floor(now() / windowMs);
      const current = counts.get(key);
      const count = current && current.window === window ? current.count + 1 : 1;
      counts.delete(key); // re-inserted: Map order doubles as recency
      counts.set(key, { window, count });
      if (counts.size > MAX_KEYS) counts.delete(counts.keys().next().value!);
      return { ok: count <= limit };
    },
  };
}

/** One limit a request is checked against. */
interface Check {
  key: string;
  limit: number;
  windowMs: number;
}

/** The limits a request counts against, cheapest refusal first: the session, the visitor's minute and day, the site. */
function checksFor(limits: AgentServerLimits, req: Request, session: string | undefined): Check[] {
  const visitor = visitorOf(req);
  const checks: Check[] = [];
  if (limits.perSession !== undefined && session)
    checks.push({ key: `perSession:${session}`, limit: limits.perSession, windowMs: SESSION_WINDOW });
  if (limits.perMinute !== undefined) checks.push({ key: `perMinute:${visitor}`, limit: limits.perMinute, windowMs: MINUTE });
  if (limits.perDay !== undefined) checks.push({ key: `perDay:${visitor}`, limit: limits.perDay, windowMs: DAY });
  if (limits.daily !== undefined) checks.push({ key: "daily:site", limit: limits.daily, windowMs: DAY });
  return checks;
}

/** Seconds until the fixed window of `windowMs` that holds `at` ends: the `Retry-After` of a refusal. */
export const retryAfter = (windowMs: number, at: number = Date.now()): number =>
  Math.max(1, Math.ceil((windowMs - (at % windowMs)) / 1000));

/**
 * The limiter for `limits`: `check(req, session)` resolves a 429 (with `Retry-After`) when the request is over a
 * limit, else undefined. A store that throws lets the request through and is logged once (`log`): a limit that
 * cannot be counted never takes the site down.
 */
export function createLimiter(
  limits: AgentServerLimits,
  log: (line: string) => void,
): { check(req: Request, session: string | undefined): Promise<Response | undefined> } {
  for (const name of ["perMinute", "perDay", "perSession", "daily"] as const) {
    const value = limits[name];
    if (value !== undefined && (!Number.isInteger(value) || value < 1)) {
      throw new TypeError(`[webmcp-agents] limits.${name} must be a positive integer, got ${JSON.stringify(value)}.`);
    }
  }
  if (limits.origin !== undefined && limits.origin !== "same") {
    throw new TypeError(`[webmcp-agents] limits.origin takes "same", got ${JSON.stringify(limits.origin)}.`);
  }
  const store = limits.store ?? createMemoryLimitStore();
  let warned = false;
  return {
    async check(req, session) {
      for (const { key, limit, windowMs } of checksFor(limits, req, session)) {
        let hit: LimitHit;
        try {
          hit = await store.hit(key, limit, windowMs);
        } catch (err) {
          if (!warned) {
            warned = true;
            log(
              `The limit store failed, so requests are served without limits until it answers (logged once): ${String((err as Error)?.message ?? err)}`,
            );
          }
          return undefined;
        }
        if (!hit.ok) {
          return new Response(JSON.stringify({ error: "rate_limited" }), {
            status: 429,
            headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(retryAfter(windowMs)) },
          });
        }
      }
      return undefined;
    },
  };
}
