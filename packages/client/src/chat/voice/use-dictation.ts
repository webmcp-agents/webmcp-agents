/**
 * Dictation into the message box (R-STT-1 to R-STT-5, R-STT-10): the microphone opened only in the person's press,
 * text at the caret with partial text replaced by final, the same press again to stop, Escape to discard, closing the
 * chat to stop, and the microphone released on every way out. Drives any `Transcriber`.
 */
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { ChatErrorCode } from "../customize/types";
import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { MicrophoneCapture, Transcriber } from "../voice-types";
import type { VoiceChat } from "./chat";
import { useVoicePrepare, type VoicePrepare } from "./consent";
import { createDictationDraft, type DictationDraft, type DraftState } from "./draft";
import { voiceErrorCode } from "./errors";
import { AUTO_LANGUAGE, supportsLanguage } from "@webmcp-agents/core/internal";
import { useLevelMeter } from "./level";
import { useVoiceLanguage, useVoiceModels } from "./resource";
import { useServerVoice } from "./server-voice";

/** Where dictation is: `preparing` (the microphone, a model loading), `listening`, `stopping` (the last words). */
export type DictationState = "idle" | "preparing" | "listening" | "stopping";

/** What the live region says, once each: listening started, stopped (text kept), or discarded (Escape). */
export type DictationAnnouncement = "started" | "stopped" | "discarded";

/** Options for {@link useDictation}. */
export interface UseDictationOptions {
  /**
   * The chat (`useAgentChat()`): its language, and the agent server whose manifest says whether the server transcribes
   * (then dictation posts to the server's `/transcribe`, with no engine passed). Default: none.
   */
  chat?: VoiceChat;
  /**
   * The transcriber, winning over the server's (`createLocalTranscriber()` runs on the device). Default: the server's
   * when the manifest has `transcription.enabled`. Without either (or without `openMicrophone`), dictation is not
   * offered.
   */
  transcriber?: Transcriber;
  /**
   * The language to recognise (BCP 47), or `"auto"` for a multilingual transcriber to detect it. Default: the chat's
   * locale (`"en"` without a chat).
   */
  language?: string;
  /** The message box's value. */
  value: string;
  /** Set the message box's value (the composer's controlled draft). */
  setValue(value: string): void;
  /** The message box, for the caret and the focus. */
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** Whether the chat is open. Turning false stops dictation, keeping the text. Default true. */
  open?: boolean;
  /** The microphone the person picked. Default: the system's default input. */
  deviceId?: string;
}

/** Dictation's state and actions: what `MicButton` and a replacement for it are given. */
export interface DictationControls {
  /** Whether dictation is offered at all (a transcriber that can open the microphone). */
  available: boolean;
  state: DictationState;
  /** The input level now, 0–1 (0 when not listening). Polled by the meter. */
  level(): number;
  /** The button: start when idle (in the person's press), stop otherwise. */
  toggle(): void;
  /** Stop and keep the text (the last phrase is finalised). */
  stop(): void;
  /** Stop and put the box back as it was before this dictation (Escape). */
  discard(): void;
  /** The last failure, as a catalog code (microphone blocked or missing, a limit, an endpoint not set up), or null. */
  error: ChatErrorCode | null;
  /** The transcriber's status (unavailable with a reason, a download to offer…). */
  status: AdapterStatus | undefined;
  /** Whether the transcriber's `languages` cover the dictation's language. */
  languageSupported: boolean;
  /** The download offer and its progress, through the chat's download card. */
  download: VoicePrepare;
  /** The latest announcement and a counter that changes with each one (so the same words can be said twice). */
  announcement: { kind: DictationAnnouncement; id: number } | null;
  /** The transcriber dictation runs on: the app's, else the server's; undefined while there is none. */
  transcriber: Transcriber | undefined;
  /** The language it recognises (BCP 47, or `"auto"`). */
  language: string;
  /** The transcriber's model name (its selected model, else its label), for the button's messages and the download card. */
  name: string | undefined;
  /** The transcriber's models (`models()`), the same array while unchanged; empty when it has none. */
  models: readonly ModelChoice[];
  /**
   * Put it on the element that shows the input level: `--wa-chat-mic-level` (0–1) is set there once per frame while
   * dictation listens (never under reduced motion).
   */
  meterRef: RefObject<HTMLElement | null>;
}

/** An iterable that yields nothing and ends when `signal` aborts (for a transcriber that records by itself). */
async function* silence(signal: AbortSignal): AsyncGenerator<Float32Array> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

interface Session {
  controller: AbortController;
  mic?: MicrophoneCapture;
  draft?: DictationDraft;
  discarded: boolean;
}

/**
 * Dictation for one message box. The microphone is asked for only inside `toggle()`, the person's press (R-STT-4),
 * never on mount; every way out stops it (R-STT-3).
 *
 * @example
 * const chat = useAgentChat({ agent: shopper });
 * const dictation = useDictation({ chat, value, setValue, inputRef });
 * <MicButton dictation={dictation} />
 */
export function useDictation({
  chat,
  transcriber: given,
  language: asked,
  value,
  setValue,
  inputRef,
  open = true,
  deviceId,
}: UseDictationOptions): DictationControls {
  const server = useServerVoice(chat?.server, "transcription", !given);
  const transcriber = given ?? server;
  const locale = chat?.t.locale ?? "en";
  // "auto" only for a transcriber that detects the language itself; a fixed list hears the chat's
  const wanted = asked ?? locale;
  const language = wanted === AUTO_LANGUAGE && transcriber && transcriber.languages !== "any" ? locale : wanted;
  const download = useVoicePrepare(transcriber);
  useVoiceLanguage(transcriber, language);
  const models = useVoiceModels(transcriber);
  const [state, setState] = useState<DictationState>("idle");
  const [error, setError] = useState<ChatErrorCode | null>(null);
  const [announcement, setAnnouncement] = useState<DictationControls["announcement"]>(null);
  const session = useRef<Session | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const setValueRef = useRef(setValue);
  setValueRef.current = setValue;

  const announce = useCallback((kind: DictationAnnouncement) => setAnnouncement((a) => ({ kind, id: (a?.id ?? 0) + 1 })), []);

  /** Put `next` in the box and the caret after the dictated text, once React has rendered it. */
  const write = useCallback(
    (next: DraftState) => {
      valueRef.current = next.value;
      setValueRef.current(next.value);
      const place = (): void => {
        const input = inputRef.current;
        if (input && input.value === next.value) input.setSelectionRange(next.caret, next.caret);
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(place);
      else queueMicrotask(place);
    },
    [inputRef],
  );

  const stop = useCallback(() => {
    const s = session.current;
    if (!s || s.controller.signal.aborted) return;
    setState("stopping");
    // the transcriber hears the stop first (it finishes the phrase in progress), then the capture ends
    s.controller.abort();
    s.mic?.stop();
  }, []);

  const discard = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.discarded = true;
    if (s.draft?.touched) write(s.draft.restore(valueRef.current));
    s.controller.abort();
    s.mic?.stop();
  }, [write]);

  const start = useCallback(() => {
    if (!transcriber?.openMicrophone || session.current) return;
    setError(null);
    // a transcriber never recognises another language without saying so (R-STT-8)
    if (!supportsLanguage(transcriber.languages, language)) {
      setError("voice_language_unsupported");
      return;
    }
    const readiness = download.ensure();
    if (readiness === "unavailable") {
      const now = transcriber.status?.();
      setError(now?.state === "unavailable" ? (now.code ?? "voice_unavailable") : "voice_unavailable");
      return;
    }
    if (readiness === "offered") return; // the download card asks first; nothing is fetched
    // ---------- 1. inside the press: the microphone (the permission prompt) ----------
    const s: Session = { controller: new AbortController(), discarded: false };
    session.current = s;
    const { signal } = s.controller;
    let opening: Promise<MicrophoneCapture>;
    try {
      opening = transcriber.openMicrophone({ deviceId, signal });
    } catch (err) {
      opening = Promise.reject(err);
    }
    setState("preparing");
    const lang = language;
    void (async () => {
      let mic: MicrophoneCapture | undefined;
      try {
        mic = await opening;
        s.mic = mic;
        if (signal.aborted) return;
        // ---------- 2. a model on the device loads (no question asked: it is already here) ----------
        if (readiness === "loading") await download.whenReady();
        if (signal.aborted) return;
        // ---------- 3. listen: text at the caret ----------
        const input = inputRef.current;
        const current = valueRef.current;
        const from = input && input.value === current ? input.selectionStart : current.length;
        const to = input && input.value === current ? input.selectionEnd : from;
        const draft = createDictationDraft(current, from, to);
        s.draft = draft;
        setState("listening");
        announce("started");
        let audio: AsyncIterable<Float32Array> = mic.frames;
        if (transcriber.listensItself) {
          // it records by itself: read the capture anyway (the level meter), hand it nothing
          const frames = mic.frames;
          void (async () => {
            for await (const _ of frames) if (signal.aborted) break;
          })().catch(() => {});
          audio = silence(signal);
        }
        let heard = false;
        for await (const chunk of transcriber.listen({ audio, language: lang, signal })) {
          if (s.discarded) break;
          if (chunk.text.trim()) heard = true;
          write(draft.apply(chunk, valueRef.current));
        }
        // a dictation that ended with no words at all (too quiet, too short, nothing recognised) says so
        if (!heard && !s.discarded) setError("voice_not_heard");
      } catch (err) {
        // a press again while the microphone was still opening cancels it: that is not a failure
        if (!s.discarded && !(signal.aborted && !s.mic)) {
          // a transcriber that learned at this press that it needs a download (the browser's language pack, probed
          // only now) offers it: the card asks, nothing is fetched yet
          if (transcriber.status?.().state === "needs-download") download.ensure();
          else {
            const code = voiceErrorCode(err);
            if (code) setError(code);
          }
        }
      } finally {
        mic?.stop();
        if (!s.controller.signal.aborted) s.controller.abort();
        if (session.current === s) session.current = null;
        setState("idle");
        if (s.discarded) announce("discarded");
        else if (s.draft) {
          announce("stopped");
          inputRef.current?.focus();
        }
      }
    })();
  }, [transcriber, download, deviceId, language, inputRef, announce, write]);

  const toggle = useCallback(() => {
    if (session.current) stop();
    else start();
  }, [start, stop]);

  // ---------- Escape discards; closing the chat stops; unmounting releases the microphone ----------
  const active = state !== "idle";
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation(); // Escape ends the dictation, not the chat
      discard();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, discard]);
  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);
  useEffect(
    () => () => {
      const s = session.current;
      s?.controller.abort();
      s?.mic?.stop();
    },
    [],
  );
  // a transcriber swapped mid-dictation: the old one's session ends
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the transcriber changes
  useEffect(() => () => stop(), [transcriber]);

  const level = useCallback(() => session.current?.mic?.level() ?? 0, []);
  const meterRef = useRef<HTMLElement | null>(null);
  useLevelMeter(meterRef, level, state === "listening");
  return {
    available: !!transcriber?.openMicrophone,
    state,
    level,
    toggle,
    stop,
    discard,
    error,
    status: download.status,
    languageSupported: !transcriber || supportsLanguage(transcriber.languages, language),
    download,
    announcement,
    transcriber,
    language,
    name: models.find((m) => m.selected)?.label ?? transcriber?.label,
    models,
    meterRef,
  };
}
