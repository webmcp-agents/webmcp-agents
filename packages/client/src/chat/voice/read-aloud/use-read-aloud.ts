/**
 * Read-aloud (R-TTS-1 to R-TTS-3, R-TTS-6, R-TTS-9, R-TTS-10): one message at a time, started only by the person's
 * press, stopped by a second press, another message's press, sending, a new conversation or closing the chat. Only
 * the message's text parts are spoken. An on-device voice that is not on the device is offered through the download
 * card first; one already there loads without asking.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatErrorCode } from "../../customize/types";
import type { AgentMessage, AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { Speaker, SpeechPlayback } from "../../voice-types";
import type { VoiceChat } from "../chat";
import { useVoicePrepare, type VoicePrepare } from "../consent";
import { voiceErrorCode } from "../errors";
import { textLanguage } from "@webmcp-agents/core/internal";
import { AUTO_LANGUAGE, supportsLanguage } from "@webmcp-agents/core/internal";
import { useVoiceLanguage, useVoiceModels } from "../resource";
import { useServerVoice } from "../server-voice";
import { spokenText } from "./spoken-text";

/** Where the message being read is: getting the voice ready (loading, the first sentence synthesising), or sounding. */
export type ReadAloudState = "idle" | "preparing" | "playing";

/** What is said once to assistive technology: reading started, or it stopped. */
export type ReadAloudAnnouncement = "started" | "stopped";

/** Options for {@link useReadAloud}. */
export interface UseReadAloudOptions {
  /**
   * The chat (`useAgentChat()`): its language, and the agent server whose manifest says whether the server speaks
   * (then reading posts to the server's `/speech`, with no speaker passed). Default: none.
   */
  chat?: VoiceChat;
  /**
   * The speaker, winning over the server's (`createLocalSpeaker()` speaks on the device). Default: the server's when
   * the manifest has `speech.enabled`. Without either (or without `createPlayback`), read-aloud is not offered.
   */
  speaker?: Speaker;
  /** The language to read in (BCP 47): the app's `voiceLanguage`. Default: the chat's locale (`"en"` without a chat). */
  language?: string;
  /** Whether the chat is open. Turning false stops reading. Default true. */
  open?: boolean;
}

/** Read-aloud's state and actions, for the message list's speaker buttons and the voice's download card. */
export interface ReadAloudControls {
  /** Whether read-aloud is offered at all (a speaker that can play). */
  available: boolean;
  /** The message being read, or null. */
  activeId: string | null;
  /** That message's state (`idle` when none is read). */
  state: ReadAloudState;
  /** The state of one message's control. */
  stateOf(messageId: string): ReadAloudState;
  /**
   * The press on a message's control: read it (stopping any other), or stop it when it is the one being read. Call it
   * from the click itself: the audio is started in that gesture, as browsers ask.
   */
  toggle(message: AgentMessage): void;
  /** Stop reading now (sending, a new conversation, closing). Idempotent. */
  stop(): void;
  /** The last press's failure and the message it was on, or null. */
  error: { messageId: string; code: ChatErrorCode } | null;
  /** The speaker's status. */
  status: AdapterStatus | undefined;
  /** Whether the speaker speaks `language`. */
  languageSupported: boolean;
  /** The download flow of an on-device voice (its card in the chat). */
  download: VoicePrepare;
  /** The latest announcement and a counter that changes with each one. */
  announcement: { kind: ReadAloudAnnouncement; id: number } | null;
  /**
   * The message whose press offered the voice's download (the card shows beside it), or null. Kept while the card is
   * shown, so the download's progress stays with that message.
   */
  offeredFor: string | null;
  /** The speaker read-aloud runs on: the app's, else the server's; undefined while there is none. */
  speaker: Speaker | undefined;
  /** The language it reads in (BCP 47). */
  language: string;
  /** The speaker's voice name (its selected model, else its label), for the download card. */
  name: string | undefined;
  /** The speaker's models (`models()`), the same array while unchanged; empty when it has none. */
  models: readonly ModelChoice[];
}

/** Whether a message gets a read-aloud control: an assistant message with words in it. */
export const canReadAloud = (message: AgentMessage): boolean => message.role === "assistant" && spokenText(message) !== "";

/**
 * Read-aloud for the chat's messages.
 *
 * @example
 * const read = useReadAloud({ chat });
 * <button onClick={() => read.toggle(message)} aria-pressed={read.stateOf(message.id) !== "idle"} />
 */
export function useReadAloud({ chat, speaker: given, language: asked, open = true }: UseReadAloudOptions): ReadAloudControls {
  const server = useServerVoice(chat?.server, "speech", !given);
  const speaker = given ?? server;
  const locale = chat?.t.locale ?? "en";
  const language = !asked || asked === AUTO_LANGUAGE ? locale : asked;
  useVoiceLanguage(speaker, language);
  const download = useVoicePrepare(speaker);
  const models = useVoiceModels(speaker);
  const [offeredFor, setOfferedFor] = useState<string | null>(null);
  const [active, setActive] = useState<{ id: string; state: ReadAloudState } | null>(null);
  const [error, setError] = useState<ReadAloudControls["error"]>(null);
  const [announcement, setAnnouncement] = useState<ReadAloudControls["announcement"]>(null);
  const current = useRef<{ id: string; controller: AbortController } | null>(null);
  const playback = useRef<SpeechPlayback | null>(null);
  const languageSupported = supportsLanguage(speaker?.languages, language);
  const available = !!speaker?.createPlayback;

  const announce = useCallback((kind: ReadAloudAnnouncement) => setAnnouncement((a) => ({ kind, id: (a?.id ?? 0) + 1 })), []);

  const stop = useCallback(() => {
    const reading = current.current;
    if (!reading) return;
    current.current = null;
    reading.controller.abort();
    playback.current?.stop();
    setActive(null);
    announce("stopped");
  }, [announce]);

  const toggle = useCallback(
    (message: AgentMessage) => {
      if (!speaker?.createPlayback) return;
      const same = current.current?.id === message.id;
      stop();
      if (same) return;
      setError(null);
      const fail = (code: ChatErrorCode) => setError({ messageId: message.id, code });
      const text = spokenText(message);
      if (!text) return;
      // the reply's own language when its script shows one the speaker has (an Arabic reply on an English page),
      // else the chat's
      const detected = textLanguage(text, language);
      const readIn = detected !== language && supportsLanguage(speaker.languages, detected) ? detected : language;
      if (!supportsLanguage(speaker.languages, readIn)) return fail("speech_language");

      // ---------- 1. the voice: ready, loading from the device, or offered for download (nothing fetched) ----------
      const readiness = download.ensure();
      if (readiness === "offered") {
        setOfferedFor(message.id);
        return;
      }
      if (readiness === "unavailable") {
        const now = speaker.status?.();
        return fail((now?.state === "unavailable" && now.code ? now.code : "speech_language") as ChatErrorCode);
      }

      // ---------- 2. the audio, made in this press (autoplay rules), reused by later presses ----------
      try {
        playback.current ??= speaker.createPlayback();
      } catch (err) {
        return fail(voiceErrorCode(err, "speech_failed") ?? "speech_failed");
      }
      const out = playback.current;
      const controller = new AbortController();
      const reading = { id: message.id, controller };
      current.current = reading;
      setActive({ id: message.id, state: "preparing" });
      announce("started");
      const mine = () => current.current === reading;
      const unsubscribe = out.subscribe(() => {
        if (mine() && out.playing()) setActive({ id: message.id, state: "playing" });
      });

      // ---------- 3. read it, sentence by sentence; whatever way it ends, the control returns to idle ----------
      void (async () => {
        try {
          if (readiness === "loading") await download.whenReady();
          if (controller.signal.aborted) return;
          await out.play(speaker.speak({ text, language: readIn, signal: controller.signal }), controller.signal);
        } catch (err) {
          const code = controller.signal.aborted ? null : voiceErrorCode(err, "speech_failed");
          if (code && mine()) fail(code);
        } finally {
          unsubscribe();
          if (mine()) {
            current.current = null;
            setActive(null);
            announce("stopped");
          }
        }
      })();
    },
    [speaker, language, download, stop, announce],
  );

  // closing the chat stops it (R-TTS-2)
  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);
  // another speaker (or leaving) stops it and releases the audio
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the speaker changes
  useEffect(
    () => () => {
      current.current?.controller.abort();
      current.current = null;
      playback.current?.close();
      playback.current = null;
    },
    [speaker],
  );

  // the card is gone (downloaded, cancelled): no message holds it
  useEffect(() => {
    if (!download.card) setOfferedFor(null);
  }, [download.card]);

  const stateOf = useCallback((messageId: string): ReadAloudState => (active?.id === messageId ? active.state : "idle"), [active]);
  return {
    available,
    activeId: active?.id ?? null,
    state: active?.state ?? "idle",
    stateOf,
    toggle,
    stop,
    error,
    status: download.status,
    languageSupported,
    download,
    announcement,
    offeredFor: download.card ? offeredFor : null,
    speaker,
    language,
    name: models.find((m) => m.selected)?.label ?? speaker?.label,
    models,
  };
}
