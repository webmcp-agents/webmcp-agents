/**
 * Voice mode in the chat (R-VOICE-1, R-VOICE-2, R-VOICE-11, R-VOICE-12): a session of any `VoiceEngine` started only
 * from the person's press, after one consent for every model it downloads; ended by the same control, Escape, the
 * chat closing or unmounting; the microphone released and playback stopped every way out (the engine's `end`), the
 * conversation kept (the session's bridge, `openVoice`), and why it ended said in the page's language.
 */
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { createTranslator } from "../../customize/translate";
import type { ChatErrorCode, Translate } from "../../customize/types";
import type { VoiceBridge } from "../../session/voice-bridge";
import type { AgentChat } from "../../session/use-agent-chat";
import type { AgentSession } from "../../session/use-agent-session";
import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { VoiceEnd, VoiceEngine, VoiceSession, VoiceState } from "../../voice-types";
import type { VoiceChat } from "../chat";
import { useVoicePrepare, type VoicePrepare } from "../consent";
import { AUTO_LANGUAGE } from "@webmcp-agents/core/internal";
import { useLevelMeter } from "../level";
import { useVoiceLanguage, useVoiceModels } from "../resource";
import { useServerVoice } from "../server-voice";

/** Where voice mode is: `idle` (off), or the session's own state while one runs. */
export type VoiceModeState = "idle" | Exclude<VoiceState, "ended">;

/** What the live region says, once per change. */
export type VoiceModeAnnouncement = Exclude<VoiceModeState, "idle"> | "muted" | "unmuted" | "ended";

/** Options for {@link useVoiceMode}. */
export interface UseVoiceModeOptions {
  /**
   * The chat (`useAgentChat()`): the conversation the voice turns go into, its language and strings, and the agent
   * server whose manifest says whether the server offers realtime voice (then voice mode runs on it, with no engine
   * passed). Default: none (then `session` is required).
   */
  chat?: VoiceChat & Pick<AgentChat, "session">;
  /**
   * The engine, winning over the server's (`createCascadeVoice(…)` on the device). Default: the server's realtime
   * voice when the manifest has `realtime.enabled`. Without either, voice mode is not offered.
   */
  engine?: VoiceEngine;
  /** The conversation the voice turns go into. Default: `chat.session`. */
  session?: Pick<AgentSession, "openVoice">;
  /** The language to listen and speak in (BCP 47). Default: the chat's locale (`"en"` without a chat). */
  language?: string;
  /** The chat's strings in the page's language, for the lines an engine speaks itself. Default: `chat.t`. */
  translate?: Translate;
  /** Whether the chat is open. Turning false ends the session (`reason: "closed"`). Default true. */
  open?: boolean;
  /** The microphone the person picked. Default: the system's default input. */
  deviceId?: string;
}

/** Voice mode's state and actions: what `VoiceControl` and a replacement for it are given. */
export interface VoiceModeControls {
  /** Whether voice mode is offered (an engine was given). */
  available: boolean;
  state: VoiceModeState;
  /** The microphone is muted: nothing said is heard; the session stays open. */
  muted: boolean;
  /** The input level now, 0–1 (0 when muted or not listening). Poll it once per frame while listening. */
  level(): number;
  /** The agent's voice level now, 0–1, while it speaks; `undefined` when the engine does not report one. */
  outputLevel?(): number | undefined;
  /**
   * The voice control's press: start when idle (the microphone and audio playback are asked for in this gesture; a
   * model not on the device is offered first, and the person presses again once it is here), end otherwise.
   */
  toggle(): void;
  /** Mute (`true`, the default) or unmute. */
  mute(muted?: boolean): void;
  /** End the session: `"user"` (default) or `"closed"`. Nothing when none runs. */
  end(reason?: "user" | "closed"): void;
  /**
   * How the last session ended: the chat says why, with the control to start again. Cleared when a new one starts, or
   * when the person moves on (any press, or Escape).
   */
  lastEnd: VoiceEnd | null;
  /** A failure before a session could start (the engine is unavailable here), as a catalog code, or null. */
  error: ChatErrorCode | null;
  /** The engine's status (a download to offer, unavailable with a reason…). */
  status: AdapterStatus | undefined;
  /** The download offer and its progress, through the chat's download card. */
  download: VoicePrepare;
  /** What the engine would download (`VoiceEngine.downloads`), each with its size, for the one offer (R-VOICE-12). */
  downloads: readonly ModelChoice[];
  /** The latest announcement, with a counter that changes with each one. */
  announcement: { kind: VoiceModeAnnouncement; id: number } | null;
  /** The engine voice mode runs on: the app's, else the server's; undefined while there is none. */
  engine: VoiceEngine | undefined;
  /** The language it listens and speaks in (BCP 47). */
  language: string;
  /** The engine's name (its selected model, else its label), for the control and the download card. */
  name: string | undefined;
  /** The engine's models (`models()`), the same array while unchanged; empty when it has none. */
  models: readonly ModelChoice[];
  /**
   * Put it on the element that shows the level: `--wa-chat-mic-level` (0–1) follows the person while they talk unmuted
   * and the agent while it speaks (when the engine reports its level), once per frame, never under reduced motion.
   */
  meterRef: RefObject<HTMLElement | null>;
}

interface Running {
  session: VoiceSession;
  bridge: VoiceBridge;
  off: () => void;
}

/**
 * Voice mode for one chat. The engine's `start` is called only inside `toggle()`, the person's press, never on mount;
 * Escape with focus in the chat, a new conversation or a restore, `open` turning false and unmounting all end it.
 *
 * @example
 * const chat = useAgentChat({ agent: shopper });
 * const voice = useVoiceMode({ chat });
 * <VoiceControl voice={voice} />
 */
export function useVoiceMode({
  chat,
  engine: given,
  session: givenSession,
  language: asked,
  translate: givenTranslate,
  open = true,
  deviceId,
}: UseVoiceModeOptions): VoiceModeControls {
  const server = useServerVoice(chat?.server, "realtime", !given);
  const engine = given ?? server;
  const session = givenSession ?? chat?.session ?? NO_SESSION;
  const locale = chat?.t.locale ?? "en";
  const language = !asked || asked === AUTO_LANGUAGE ? locale : asked;
  const translate = givenTranslate ?? chat?.t ?? DEFAULT_TRANSLATE;
  const download = useVoicePrepare(engine);
  useVoiceLanguage(engine, language);
  const models = useVoiceModels(engine);
  const [state, setState] = useState<VoiceModeState>("idle");
  const [muted, setMuted] = useState(false);
  const [lastEnd, setLastEnd] = useState<VoiceEnd | null>(null);
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [announcement, setAnnouncement] = useState<VoiceModeControls["announcement"]>(null);
  const running = useRef<Running | null>(null);
  const announce = useCallback((kind: VoiceModeAnnouncement) => setAnnouncement((a) => ({ kind, id: (a?.id ?? 0) + 1 })), []);

  // what the press needs, read fresh inside it
  const latest = useRef({ engine, session, language, translate, deviceId });
  latest.current = { engine, session, language, translate, deviceId };

  const end = useCallback((reason: "user" | "closed" = "user") => {
    running.current?.session.end(reason);
  }, []);

  const start = useCallback(() => {
    const { engine: current, session: chat, language: lang, translate: t, deviceId: device } = latest.current;
    if (!current || running.current) return;
    setError(null);
    const readiness = download.ensure();
    if (readiness === "unavailable") {
      const now = current.status?.();
      setError(now?.state === "unavailable" ? (now.code ?? "voice_unavailable") : "voice_unavailable");
      return;
    }
    if (readiness === "offered") return; // the download card asks first; nothing is fetched, nothing is opened
    // ---------- in the press: the engine opens the microphone and the audio context in this gesture ----------
    const bridge = chat.openVoice({ language: lang, translate: t, ...(device && { deviceId: device }) });
    let voice: VoiceSession;
    try {
      voice = current.start(bridge.context);
    } catch (err) {
      bridge.close();
      setLastEnd({ reason: "error", code: "voice_failed", error: err instanceof Error ? err.message : String(err) });
      announce("ended");
      return;
    }
    setLastEnd(null);
    let seen = voice.snapshot();
    const sync = (): void => {
      const next = voice.snapshot();
      if (next.state === "ended") return; // `ended` settles it
      if (next.state !== seen.state) announce(next.state);
      if (next.muted !== seen.muted) announce(next.muted ? "muted" : "unmuted");
      seen = next;
      setState(next.state);
      setMuted(next.muted);
    };
    const offState = voice.subscribe(sync);
    // a new conversation or a restore: the reply being said belongs to a conversation that is gone, so it stops now
    const offReset = bridge.onReset(() => voice.end("closed"));
    const off = (): void => {
      offState();
      offReset();
    };
    running.current = { session: voice, bridge, off };
    setState(seen.state === "ended" ? "idle" : seen.state);
    setMuted(seen.muted);
    void voice.ended.then((result) => {
      off();
      // the session is over: the conversation stays; a reply still running ends at its next step boundary
      bridge.close();
      if (running.current?.session === voice) running.current = null;
      setState("idle");
      setMuted(false);
      setLastEnd(result);
      announce("ended");
    });
  }, [download, announce]);

  const toggle = useCallback(() => {
    if (running.current) end("user");
    else start();
  }, [start, end]);

  const mute = useCallback((next = true) => running.current?.session.mute(next), []);

  // ---------- Escape ends it; closing the chat ends it; unmounting ends it ----------
  const active = state !== "idle";
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.isComposing) return;
      // only from inside the chat's own UI: the page's Escape (its dialog, its menu) is the page's
      const inChat = e.composedPath().some((node) => node instanceof Element && node.hasAttribute(UI_HOST_ATTR));
      if (!inChat) return;
      e.preventDefault();
      e.stopPropagation(); // in the chat, Escape ends voice mode, not the chat
      end("user");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, end]);
  // ---------- why it ended stays until the person moves on: any press or Escape, on the page or in the chat ----------
  const notice = !active && (!!lastEnd || !!error);
  useEffect(() => {
    if (!notice) return;
    const dismiss = (): void => {
      setLastEnd(null);
      setError(null);
      setAnnouncement(null); // else the live region re-reads the plain "Voice mode ended."
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !e.isComposing) dismiss();
    };
    // capture: a press the page or a primitive stops still counts; a press on Start clears it anyway
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [notice]);
  useEffect(() => {
    if (!open) end("closed");
  }, [open, end]);
  useEffect(() => () => end("closed"), [end]);
  // another engine: the old one's session ends
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the engine changes
  useEffect(() => () => end("closed"), [engine]);

  const level = useCallback(() => running.current?.session.level() ?? 0, []);
  const outputLevel = useCallback(() => running.current?.session.outputLevel?.(), []);
  const meterRef = useRef<HTMLElement | null>(null);
  const speaking = state === "speaking";
  const meterLevel = useCallback(() => (speaking ? (outputLevel() ?? 0) : level()), [speaking, level, outputLevel]);
  useLevelMeter(meterRef, meterLevel, (state === "listening" && !muted) || speaking);
  return {
    available: !!engine && session !== NO_SESSION,
    state,
    muted,
    level,
    outputLevel,
    toggle,
    mute,
    end,
    lastEnd,
    error,
    status: download.status,
    download,
    downloads: engine?.downloads?.() ?? [],
    announcement,
    engine,
    language,
    name: models.find((m) => m.selected)?.label ?? engine?.label,
    models,
    meterRef,
  };
}

/** The strings without a chat: English. */
const DEFAULT_TRANSLATE = createTranslator();

/** Without a chat or a session, a press has no conversation to open: voice mode is not offered then. */
const NO_SESSION: Pick<AgentSession, "openVoice"> = {
  openVoice() {
    throw new Error("useVoiceMode needs `chat` (useAgentChat()) or `session`.");
  },
};
