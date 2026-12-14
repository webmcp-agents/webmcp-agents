/**
 * The browser's own speech recognition, on the device only (D31): `processLocally = true` on every recognition, the
 * language pack asked for through `SpeechRecognition.available` / `install`, and `unavailable` wherever the browser
 * cannot recognise on the device. It never falls back to the browser's cloud recognition (R-STT-6).
 */
import type { AdapterStatus, ChatErrorCode } from "@webmcp-agents/core/internal";
import type { Transcriber, TranscriptChunk, VoiceError } from "../../chat/voice-types";
import { openMicrophone } from "../audio/capture";
import { createAsyncQueue } from "../audio/queue";

/** What `SpeechRecognition.available()` answers (Chrome 139+, Firefox 160). */
export type RecognitionAvailability = "available" | "downloadable" | "downloading" | "unavailable";

/** One recognition result's best alternative. */
interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: { transcript: string };
}

/** The `result` event of a recognition. */
interface RecognitionResultEventLike {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResultLike };
}

/** A `SpeechRecognition` instance, typed locally: `processLocally` is newer than TypeScript's DOM types. */
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  onresult: ((event: RecognitionResultEventLike) => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

/** The `SpeechRecognition` class with the on-device statics. */
export interface SpeechRecognitionClass {
  new (): SpeechRecognitionLike;
  available?(options: { langs: string[]; processLocally: boolean }): Promise<RecognitionAvailability>;
  install?(options: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}

/** Options for {@link createBrowserTranscriber}. */
export interface BrowserTranscriberOptions {
  /**
   * The recognition class. Default: the page's `SpeechRecognition` (or `webkitSpeechRecognition`). Tests pass a stand-in.
   */
  recognition?: SpeechRecognitionClass;
  /** Report text while a phrase is spoken (`interimResults`). Default true. */
  partials?: boolean;
  /** Shown when the chat names the transcriber. Default "On-device recognition". */
  label?: string;
}

/**
 * The tags tried for a primary language, in order: the language itself, then the region the browser's packs use
 * (Chrome lists Spanish as `es-ES`, English as `en-US`).
 */
const REGIONS: Record<string, readonly string[]> = {
  en: ["en-US", "en-GB"],
  es: ["es-ES", "es-US"],
  ar: ["ar-SA", "ar-EG"],
  fr: ["fr-FR"],
  de: ["de-DE"],
  it: ["it-IT"],
  pt: ["pt-BR", "pt-PT"],
  ja: ["ja-JP"],
  ko: ["ko-KR"],
  zh: ["zh-CN", "cmn-Hans-CN"],
  hi: ["hi-IN"],
  ru: ["ru-RU"],
  nl: ["nl-NL"],
};
const candidates = (language: string): string[] => {
  const primary = language.split("-")[0]!.toLowerCase();
  return [...new Set([language, ...(REGIONS[primary] ?? [])])];
};

const voiceError = (message: string, code: ChatErrorCode): VoiceError => Object.assign(new Error(message), { code });

/** A recognition `error` event as a coded failure, or null for one that ends nothing (silence, our own abort). */
function recognitionError(error: string, message?: string): VoiceError | null {
  if (error === "no-speech" || error === "aborted") return null;
  if (error === "not-allowed") return voiceError("Microphone access was refused.", "microphone_blocked");
  if (error === "audio-capture") return voiceError("No microphone was found.", "microphone_missing");
  // network, service-not-allowed, language-not-supported: never retried in the cloud
  return voiceError(`On-device recognition failed (${error}${message ? `: ${message}` : ""}).`, "voice_unavailable");
}

/**
 * The browser's built-in recognition, on the device (D31): no download from the app, no audio leaving the device.
 * Chrome and Edge 139+ on desktop and Firefox 160 recognise locally; Safari and Chrome on Android do not, and there
 * the transcriber is `unavailable`. Chrome has no Arabic pack.
 *
 * Nothing asks the engine anything until the person first presses the microphone: at mount the status comes from
 * feature detection alone (some headless Chromium builds crash the page on `SpeechRecognition.available`). The first
 * press probes the language once and keeps the answer. A language pack the browser can fetch is then offered like a
 * model download (`needs-download`): the person's click on Download calls `SpeechRecognition.install`.
 *
 * @example
 * import { createBrowserTranscriber } from "@webmcp-agents/client/voice";
 * <AgentChat transcriber={createBrowserTranscriber()} />
 */
export function createBrowserTranscriber(options: BrowserTranscriberOptions = {}): Transcriber {
  const Recognition: SpeechRecognitionClass | undefined =
    options.recognition ??
    ((globalThis as { SpeechRecognition?: SpeechRecognitionClass }).SpeechRecognition ||
      (globalThis as { webkitSpeechRecognition?: SpeechRecognitionClass }).webkitSpeechRecognition);
  const listeners = new Set<() => void>();
  let language: string | undefined;
  /** The tag the browser answered for, per language asked. */
  const tags = new Map<string, { tag: string; availability: RecognitionAvailability }>();
  let installing: { progress: number } | null = null;
  let failed: string | null = null;
  let checking: Promise<void> | null = null;
  let current: AdapterStatus = { state: "loading" };
  let key = "";

  const compute = (): AdapterStatus => {
    let next: AdapterStatus;
    const found = language ? tags.get(language) : undefined;
    if (!Recognition || typeof Recognition.available !== "function")
      next = {
        state: "unavailable",
        reason: "This browser can't recognise speech on the device.",
        code: "voice_unavailable",
      };
    else if (failed) next = { state: "error", error: failed };
    else if (installing) next = { state: "downloading", progress: installing.progress };
    else if (!language)
      next = { state: "ready" }; // the language comes with `listen`; it is checked then
    else if (!found)
      next = { state: "ready" }; // not probed yet: the first press asks the browser
    else if (found.availability === "available") next = { state: "ready" };
    else if (found.availability === "downloadable") next = { state: "needs-download" };
    else if (found.availability === "downloading") next = { state: "downloading", progress: 0 };
    else
      next = {
        state: "unavailable",
        reason: `This browser can't recognise "${language}" on the device.`,
        code: "voice_language_unsupported",
      };
    const k = JSON.stringify(next);
    if (k !== key) {
      key = k;
      current = next;
    }
    return current;
  };
  const notify = (): void => {
    compute();
    for (const listener of [...listeners]) listener();
  };

  /** Ask the browser about each tag for `lang`; the first one it can use (or fetch) wins. */
  const check = (lang: string): Promise<void> => {
    if (!Recognition?.available) return Promise.resolve();
    const run = (async () => {
      let best: { tag: string; availability: RecognitionAvailability } | undefined;
      for (const tag of candidates(lang)) {
        const availability = await Recognition.available!({ langs: [tag], processLocally: true }).catch(() => "unavailable" as const);
        if (availability === "available") {
          best = { tag, availability };
          break;
        }
        if (availability !== "unavailable" && !best) best = { tag, availability };
      }
      tags.set(lang, best ?? { tag: lang, availability: "unavailable" });
      notify();
    })();
    checking = run;
    return run;
  };

  compute();
  return {
    id: "browser-transcriber",
    label: options.label ?? "On-device recognition",
    languages: "any",
    listensItself: true,

    status: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setLanguage(next) {
      if (next === language) return;
      language = next;
      failed = null;
      notify(); // no probe here: it waits for the person's first press
    },

    async prepare(signal) {
      if (!Recognition?.install) throw voiceError("This browser can't install speech recognition.", "voice_unavailable");
      const lang = language ?? "en";
      if (!tags.has(lang)) await check(lang);
      const found = tags.get(lang);
      if (!found || found.availability === "unavailable")
        throw voiceError(`This browser can't recognise "${lang}" on the device.`, "voice_language_unsupported");
      if (found.availability === "available") return;
      if (signal?.aborted) throw new DOMException("Install cancelled", "AbortError");
      installing = { progress: 0 };
      failed = null;
      notify();
      try {
        // the browser reports no progress for a pack: the card shows the indeterminate start, then ready
        const done = Recognition.install({ langs: [found.tag], processLocally: true });
        const ok = await (signal
          ? Promise.race([
              done,
              new Promise<never>((_, reject) =>
                signal.addEventListener("abort", () => reject(new DOMException("Install cancelled", "AbortError")), { once: true }),
              ),
            ])
          : done);
        if (!ok) throw new Error(`The browser could not install recognition for "${found.tag}".`);
        tags.set(lang, { tag: found.tag, availability: "available" });
      } catch (err) {
        // a cancel leaves the browser's own install running; it is asked again next time
        if ((err as { name?: string }).name !== "AbortError") failed = (err as Error).message;
        throw err;
      } finally {
        installing = null;
        notify();
      }
    },

    openMicrophone: (request) => openMicrophone(request),

    listen({ language: lang, signal }) {
      return (async function* (): AsyncGenerator<TranscriptChunk> {
        if (!Recognition?.available) throw voiceError("This browser can't recognise speech on the device.", "voice_unavailable");
        if (checking) await checking;
        if (signal.aborted) return; // Stop pressed while the language was checked: never start recording
        if (!tags.has(lang)) await check(lang);
        if (signal.aborted) return;
        const found = tags.get(lang);
        if (found && (found.availability === "downloadable" || found.availability === "downloading"))
          // the status now reads needs-download: the chat offers the pack's download and fetches nothing yet
          throw voiceError(`The browser needs to download recognition for "${lang}" first.`, "voice_failed");
        if (found?.availability !== "available")
          throw voiceError(`This browser can't recognise "${lang}" on the device.`, "voice_language_unsupported");
        const chunks = createAsyncQueue<TranscriptChunk>();
        const recognition = new Recognition();
        recognition.processLocally = true; // before anything else: never a cloud recognition (D31)
        recognition.lang = found.tag;
        recognition.continuous = true;
        recognition.interimResults = options.partials ?? true;
        let lastPartial = "";
        recognition.onresult = (event) => {
          // Chrome may split the words not yet settled into several non-final results: they are one partial, joined,
          // since each partial replaces the one before
          const pending: string[] = [];
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i]!;
            const text = (result[0]?.transcript ?? "").trim();
            if (result.isFinal) {
              lastPartial = "";
              if (text) chunks.push({ text, final: true });
            } else if (text) pending.push(text);
          }
          const partial = pending.join(" ");
          if (partial && partial !== lastPartial) {
            lastPartial = partial;
            chunks.push({ text: partial, final: false });
          }
        };
        recognition.onerror = (event) => {
          const error = recognitionError(event.error, event.message);
          if (error) chunks.fail(error);
        };
        recognition.onend = () => {
          // a partial the browser never settled is settled as it stands
          if (lastPartial) chunks.push({ text: lastPartial, final: true });
          lastPartial = "";
          chunks.end();
        };
        const stop = (): void => recognition.stop();
        signal.addEventListener("abort", stop, { once: true });
        if (signal.aborted) return;
        recognition.start();
        try {
          yield* chunks;
        } finally {
          signal.removeEventListener("abort", stop);
          recognition.onresult = recognition.onerror = recognition.onend = null;
          recognition.abort();
        }
      })();
    },
  };
}
