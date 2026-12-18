/**
 * The voice event log: what a voice session saw and did (provider events, what it sent, state changes, tool calls,
 * requests), kept in the page so a failure can be read after the fact instead of guessed at. Off unless the page
 * turns it on: `localStorage.setItem("web-agents:voice-debug", "1")` or `globalThis.__webAgentsVoiceDebug = true`.
 * Entries go to `globalThis.__webAgentsVoiceLog` (the last {@link VOICE_LOG_SIZE}), never to a server.
 */

/** How many entries the log keeps. */
export const VOICE_LOG_SIZE = 2000;

/** One entry: when (ms since the page loaded), which part of voice, what happened, and its details. */
export interface VoiceLogEntry {
  t: number;
  source: string;
  kind: string;
  data?: Record<string, unknown>;
}

interface DebugGlobal {
  __webAgentsVoiceDebug?: boolean;
  __webAgentsVoiceLog?: VoiceLogEntry[];
}

/** Whether the log is on. Read on every call, so it can be turned on mid-session. */
export function voiceDebugOn(): boolean {
  const g = globalThis as DebugGlobal;
  if (g.__webAgentsVoiceDebug === true) return true;
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("web-agents:voice-debug") === "1";
  } catch {
    return false;
  }
}

/** Adds an entry when the log is on; never throws. */
export function voiceLog(source: string, kind: string, data?: Record<string, unknown>): void {
  if (!voiceDebugOn()) return;
  try {
    const g = globalThis as DebugGlobal;
    if (!g.__webAgentsVoiceLog) g.__webAgentsVoiceLog = [];
    const log = g.__webAgentsVoiceLog;
    const t = typeof performance !== "undefined" ? Math.round(performance.now()) : Date.now();
    log.push({ t, source, kind, ...(data && { data }) });
    if (log.length > VOICE_LOG_SIZE) log.splice(0, log.length - VOICE_LOG_SIZE);
  } catch {
    // a log never breaks voice
  }
}
