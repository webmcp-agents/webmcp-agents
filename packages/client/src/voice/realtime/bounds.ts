/**
 * A hosted session's bounds (D37, R-VOICE-9): it ends after a stretch with no speech from either side, and after a
 * maximum length. The clocks only run while the session is connected. Something under way (a reply playing, a tool
 * running, the person mid-sentence) holds the idle clock; at the maximum length the session ends after the current
 * reply, not in the middle of it.
 */

/** The bounds a session keeps: its own options capped by what the endpoint allows. */
export interface SessionLimits {
  /** The longest session, in ms. */
  maxDurationMs: number;
  /** Silence (both sides) that ends the session, in ms. */
  idleMs: number;
}

/** The defaults (D37): 10 minutes, and 60 s without speech. */
export const DEFAULT_SESSION_LIMITS: SessionLimits = { maxDurationMs: 600_000, idleMs: 60_000 };

/**
 * At the maximum length, how long the session waits at most for the current reply or tool to finish before it ends
 * anyway, in ms. A tool waiting on a confirmation must not keep a session past its bound.
 */
export const MAX_DRAIN_MS = 30_000;

/**
 * Each limit as the smaller of the engine's own and the endpoint's (a missing or invalid value does not count). The
 * endpoint's limits are the server's: the page cannot raise them.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function capLimits(own: Partial<SessionLimits> | undefined, endpoint: Partial<SessionLimits> | undefined): SessionLimits {
  const pick = (key: keyof SessionLimits): number => {
    const values = [own?.[key], endpoint?.[key]].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    return values.length ? Math.min(...values) : DEFAULT_SESSION_LIMITS[key];
  };
  return { maxDurationMs: pick("maxDurationMs"), idleMs: pick("idleMs") };
}

/** Why the bounds ended a session. */
export type BoundReason = "idle" | "max-duration";

/** The two clocks of one session. */
export interface SessionBounds {
  /** The session is connected: both clocks start. Idempotent. */
  start(): void;
  /** Speech from either side: the idle clock starts again. */
  activity(): void;
  /** Something is under way: the idle clock waits until every hold is released (call the returned function once). */
  hold(): () => void;
  /** Stop both clocks for good (the session ended). */
  stop(): void;
}

/**
 * The clocks for `limits`; `onEnd` is called at most once.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function createSessionBounds(limits: SessionLimits, onEnd: (reason: BoundReason) => void): SessionBounds {
  let started = false;
  let stopped = false;
  let holds = 0;
  let draining = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let max: ReturnType<typeof setTimeout> | undefined;
  let drain: ReturnType<typeof setTimeout> | undefined;

  const finish = (reason: BoundReason): void => {
    if (stopped) return;
    stop();
    onEnd(reason);
  };
  const armIdle = (): void => {
    clearTimeout(idle);
    idle = undefined;
    if (!started || stopped || holds > 0) return;
    idle = setTimeout(() => finish("idle"), limits.idleMs);
  };
  const stop = (): void => {
    stopped = true;
    clearTimeout(idle);
    clearTimeout(max);
    clearTimeout(drain);
  };

  return {
    start() {
      if (started || stopped) return;
      started = true;
      max = setTimeout(() => {
        // after the current reply: end now when nothing is under way, else when the last hold is released
        if (holds === 0) finish("max-duration");
        else {
          draining = true;
          drain = setTimeout(() => finish("max-duration"), MAX_DRAIN_MS);
        }
      }, limits.maxDurationMs);
      armIdle();
    },
    activity() {
      if (holds === 0) armIdle();
    },
    hold() {
      holds++;
      clearTimeout(idle);
      idle = undefined;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds--;
        if (holds > 0) return;
        if (draining) finish("max-duration");
        else armIdle();
      };
    },
    stop,
  };
}
