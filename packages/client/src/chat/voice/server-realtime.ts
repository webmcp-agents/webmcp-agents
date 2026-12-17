/**
 * Voice mode from the agent server's manifest (D13, R-VOICE-1): an engine the chat offers when the manifest has
 * `realtime.enabled`, with no voice code in the app. The person's press loads the realtime engine
 * (`@webmcp-agents/client/voice/realtime`) and the provider's package named by `realtime.provider`, then starts the session;
 * until both are here the session reads `connecting`. A package that is not installed is named in the console and
 * makes voice mode unavailable.
 */
import type { AdapterStatus } from "@webmcp-agents/core/internal";
import type { VoiceContext, VoiceEnd, VoiceEngine, VoiceSession, VoiceSessionSnapshot } from "../voice-types";
import { missingProviderMessage, REALTIME_PROVIDERS } from "./realtime-provider";
import { importVoiceRealtime } from "./voice-peer";

const CONNECTING: VoiceSessionSnapshot = Object.freeze({ state: "connecting", muted: false });

/** Why voice mode cannot run: a package missing, or a provider the chat cannot build in the browser. */
const UNAVAILABLE = (reason: string): AdapterStatus => ({ state: "unavailable", reason, code: "voice_mode_unavailable" });

/** A session whose engine is still loading: `connecting`, then the real session's state once it has started. */
function pendingSession(): { session: VoiceSession; attach(real: VoiceSession): void; fail(end: VoiceEnd): void } {
  let real: VoiceSession | undefined;
  let over: VoiceEnd | undefined;
  let snap: VoiceSessionSnapshot = CONNECTING;
  let muted = false;
  let ending: "user" | "closed" | undefined;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const l of [...listeners]) {
      try {
        l();
      } catch (err) {
        console.error(err);
      }
    }
  };
  let settle!: (end: VoiceEnd) => void;
  const ended = new Promise<VoiceEnd>((resolve) => (settle = resolve));
  const finish = (end: VoiceEnd): void => {
    if (over) return;
    over = end;
    snap = { state: "ended", muted: false, end };
    notify();
    settle(end);
  };
  return {
    session: {
      snapshot: () => real?.snapshot() ?? snap,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      level: () => real?.level() ?? 0,
      outputLevel: () => real?.outputLevel?.() ?? 0,
      mute(next = true) {
        if (real) return real.mute(next);
        muted = next;
        snap = { ...snap, muted };
        notify();
      },
      end(reason = "user") {
        if (real) return real.end(reason);
        ending = reason;
        finish({ reason });
      },
      ended,
    },
    attach(session) {
      // ended before the engine was here: the session it started ends at once
      if (over) return session.end(ending ?? "closed");
      real = session;
      if (muted) session.mute(true);
      session.subscribe(notify);
      void session.ended.then((end) => {
        over = end;
        settle(end);
      });
      notify();
    },
    fail: finish,
  };
}

/** The engine `@webmcp-agents/client/voice/realtime` builds (`realtimeEngine`, the chat's own use). */
type RealtimeFactory = (options: { model: Awaited<ReturnType<(typeof REALTIME_PROVIDERS)[string]["model"]>> }) => VoiceEngine;

/**
 * The voice-mode engine for a server whose manifest offers realtime on `provider`. Nothing loads until the person
 * presses the voice control.
 */
export function serverRealtimeVoice(provider: string): VoiceEngine {
  let status: AdapterStatus = { state: "ready" };
  let engine: VoiceEngine | undefined;
  let loading: Promise<VoiceEngine> | undefined;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const l of [...listeners]) l();
  };
  const load = (): Promise<VoiceEngine> =>
    (loading ??= (async () => {
      const known = REALTIME_PROVIDERS[provider];
      if (!known)
        throw Object.assign(new Error(`The chat cannot run realtime voice on provider "${provider}" in the browser.`), { known: false });
      const [voice, model] = await Promise.all([
        importVoiceRealtime() as Promise<{ realtimeEngine: RealtimeFactory }>,
        known.model().catch((err: unknown) => {
          throw Object.assign(new Error(missingProviderMessage(provider, known.package)), { cause: err, missing: true });
        }),
      ]);
      const built = voice.realtimeEngine({ model });
      engine = built;
      // its own status from now on (the route not set up): one engine per server, kept for the page's life
      built.subscribe?.(notify);
      notify();
      return built;
    })().catch((err: unknown) => {
      const missing = (err as { missing?: boolean }).missing === true;
      const message = err instanceof Error ? err.message : String(err);
      if (missing) console.error(message);
      else console.error(`[webmcp-agents] realtime voice could not load: ${message}`);
      // a missing package stays missing; anything else (a chunk that failed to download) is tried again next press
      if (missing || (err as { known?: boolean }).known === false) status = UNAVAILABLE(message);
      else loading = undefined;
      notify();
      throw err;
    }));

  return {
    id: "realtime",
    status: () => engine?.status?.() ?? status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(context: VoiceContext): VoiceSession {
      if (engine) return engine.start(context);
      const pending = pendingSession();
      load().then(
        (built) => {
          try {
            pending.attach(built.start(context));
          } catch (err) {
            // a start that throws ends the session with why, never a "connecting" that never ends
            pending.fail({ reason: "error", code: "voice_failed", error: err instanceof Error ? err.message : String(err) });
          }
        },
        (err: unknown) =>
          pending.fail({ reason: "error", code: "voice_mode_unavailable", error: err instanceof Error ? err.message : String(err) }),
      );
      return pending.session;
    },
  };
}
