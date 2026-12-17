/**
 * Hosted speech to text through the app's own endpoint, phrase by phrase (D30): the voice detector cuts the
 * microphone into phrases on the page, and each phrase is POSTed as 16 kHz WAV to the agent server's `/transcribe` while
 * the person goes on speaking. The provider's key stays on the server.
 */
import type { AdapterStatus, ChatErrorCode, VoiceLanguages } from "@webmcp-agents/core/internal";
import type { Transcriber, TranscriptChunk, VoiceError } from "../../../chat/voice-types";
import { openMicrophone } from "../../audio/capture";
import { SPEECH_SAMPLE_RATE } from "../../audio/constants";
import { createAsyncQueue } from "../../audio/queue";
import { createVoiceDetector, detectPhrases } from "../../vad/detector";
import { createEnergyVad } from "../../vad/energy";
import type { VadModel } from "../../vad/model";
import { encodeWav } from "./wav";
import { voiceRoute } from "../agent-server";

/** The header that carries the dictation's language (BCP 47) to the endpoint. */
export const TRANSCRIPTION_LANGUAGE_HEADER = "x-web-agents-language";

/** Options for {@link createServerTranscriber}. */
export interface ServerTranscriberOptions {
  /** The `fetch` to use without a provider (a test's server at `/api/agents`). Default: the page's. */
  fetch?: typeof fetch;
  /** Headers for every request (a Turnstile token, a session header). */
  headers?: Record<string, string> | (() => Record<string, string>);
  /**
   * The phrase detector's model. Default: the energy detector (no download, no peer). Pass Silero
   * (`loadSileroVad`, in a worker that has transformers.js) for noisy rooms.
   */
  vad?: VadModel | (() => VadModel | Promise<VadModel>);
  /**
   * The longest phrase sent in one request, in ms: a longer one is cut there and the rest is the next phrase. Default
   * 55000, under the endpoint's default 60-second limit.
   */
  maxPhraseMs?: number;
  /** The languages the endpoint's model recognises. Default `"any"` (the hosted models are multilingual). */
  languages?: VoiceLanguages;
  /** Shown when the chat names the transcriber. Default "Cloud transcription". */
  label?: string;
  /**
   * The longest one phrase's request may take, in ms, before it fails as `network` (tried once more first). Default
   * 20000: a stalled endpoint must not leave the chat "finishing the last words" for ever.
   */
  timeoutMs?: number;
}

/** The default per-request timeout of {@link createServerTranscriber}, in ms. */
export const TRANSCRIBE_TIMEOUT_MS = 20_000;

/**
 * Silence that ends a phrase in dictation, in ms: longer than the detector's default, so a thinking pause mid-sentence
 * does not split it into requests transcribed without each other's context (and mangled).
 */
export const DICTATION_SILENCE_MS = 900;

/** The shortest speech dictation sends, in ms: "yes", "no", "OK" are shorter than the detector's default. */
export const DICTATION_MIN_SPEECH_MS = 150;

/** What the endpoint answers a GET with. */
interface EndpointInfo {
  enabled?: boolean;
}

const voiceError = (message: string, code: ChatErrorCode, retryable = false): VoiceError & { retryable: boolean } =>
  Object.assign(new Error(message), { code, retryable });

/** A refused or failed request's code, from its status and JSON body. */
async function failureOf(res: Response): Promise<VoiceError> {
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string; reason?: string } | null;
  const error = body?.error;
  // a budget guard (the app's `before` hook): the day's phrases are used up, or its storage is down
  if (error === "unavailable")
    return voiceError("The site's transcription limit is reached.", body?.reason === "busy" ? "busy" : "daily_limit");
  if (error === "voice_not_configured" || res.status === 503)
    return voiceError("Transcription isn't set up on this site.", "voice_not_configured");
  if (error === "voice_too_long" || error === "voice_too_large" || res.status === 413)
    return voiceError(body?.message ?? "The phrase was over the endpoint's limit.", "voice_limit");
  // a provider failure the server sorted: a refused key, an exhausted account, a model it lacks
  if (error === "provider_auth" || error === "provider_limit" || error === "model_unavailable")
    return voiceError(body?.message ?? `Transcription failed (${res.status}).`, error);
  if (res.status === 424) return voiceError("The AI provider refused the server's key.", "provider_auth");
  if (res.status === 429) return voiceError("Too many transcription requests.", "rate_limited");
  if (res.status === 403) return voiceError("The transcription endpoint refused this page.", "voice_not_configured");
  return voiceError(body?.message ?? `Transcription failed (${res.status}).`, "voice_failed", res.status >= 500);
}

/**
 * Dictation with a hosted model behind the app's agent server (`voice.transcription` on `createWebMCPAgentServer` in
 * `@webmcp-agents/server`): ElevenLabs Scribe, Deepgram Nova, OpenAI, Groq Whisper, Mistral Voxtral, Gemini.
 * Audio goes only to that endpoint; text comes back one phrase at a time, so the first sentence is in the message box
 * before the person finishes the second.
 *
 * @example
 * import { createServerTranscriber } from "@webmcp-agents/client/voice";
 * <AgentChat transcriber={createServerTranscriber()} />   // POSTs to the provider's {endpoint}/transcribe
 */
export function createServerTranscriber(options: ServerTranscriberOptions = {}): Transcriber {
  // the provider's `{endpoint}/transcribe`
  const route = voiceRoute("transcribe", options.fetch);
  const headers = (): Record<string, string> => (typeof options.headers === "function" ? options.headers() : (options.headers ?? {}));
  const listeners = new Set<() => void>();
  let current: AdapterStatus = { state: "ready" };
  let checked = false;

  const set = (next: AdapterStatus): void => {
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    current = next;
    for (const listener of [...listeners]) listener();
  };

  /** The endpoint's GET: a site without a key says so before the person speaks. Once; a network failure is not fatal. */
  const check = async (): Promise<void> => {
    if (checked) return;
    checked = true;
    try {
      const res = await route.info({ headers: headers(), credentials: "same-origin" });
      const info = (await res.json().catch(() => ({}))) as EndpointInfo;
      if (res.ok && info.enabled === false)
        set({ state: "unavailable", reason: "Transcription isn't set up on this site.", code: "voice_not_configured" });
    } catch {
      // offline: dictation reports it when it tries
    }
  };

  const vad = async (): Promise<VadModel> =>
    options.vad === undefined ? createEnergyVad() : typeof options.vad === "function" ? await options.vad() : options.vad;

  const timeoutMs = options.timeoutMs ?? TRANSCRIBE_TIMEOUT_MS;
  /** POST one phrase, tried once more after a network failure, a timeout or a server error; resolves to its text. */
  const transcribe = async (audio: Float32Array, language: string, signal: AbortSignal): Promise<string> => {
    try {
      return await transcribeOnce(audio, language, signal);
    } catch (err) {
      if (signal.aborted || (err as { retryable?: boolean }).retryable !== true) throw err;
      return transcribeOnce(audio, language, signal);
    }
  };
  /** POST one phrase once; resolves to its text. */
  const transcribeOnce = async (audio: Float32Array, language: string, outer: AbortSignal): Promise<string> => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([outer, timeout]);
    let res: Response;
    try {
      res = await route.send({
        method: "POST",
        // "auto" (`voiceLanguage="auto"`): no hint, the endpoint's model detects the language
        headers: {
          "content-type": "audio/wav",
          ...(language && language !== "auto" && { [TRANSCRIPTION_LANGUAGE_HEADER]: language }),
          ...headers(),
        },
        body: encodeWav(audio, SPEECH_SAMPLE_RATE),
        credentials: "same-origin",
        signal,
      });
    } catch (err) {
      if (timeout.aborted && !outer.aborted) throw voiceError("Transcription took too long.", "network", true);
      if ((err as { name?: string }).name === "AbortError") throw err;
      throw voiceError("Couldn't reach the transcription endpoint.", "network", true);
    }
    if (!res.ok) throw await failureOf(res);
    let body: { text?: unknown };
    try {
      body = (await res.json()) as { text?: unknown };
    } catch {
      // a proxy's HTML page (a gateway timeout) where JSON was expected
      if (timeout.aborted && !outer.aborted) throw voiceError("Transcription took too long.", "network", true);
      throw voiceError("The transcription endpoint answered something unreadable.", "voice_failed", true);
    }
    return typeof body.text === "string" ? body.text.trim() : "";
  };

  return {
    id: "server-transcriber",
    label: options.label ?? "Cloud transcription",
    languages: options.languages ?? "any",

    status: () => current,
    subscribe(listener) {
      listeners.add(listener);
      void check();
      return () => listeners.delete(listener);
    },

    openMicrophone: (request) => openMicrophone(request),

    listen({ audio, language, signal }) {
      return (async function* (): AsyncGenerator<TranscriptChunk> {
        const detector = createVoiceDetector({
          model: await vad(),
          maxPhraseMs: options.maxPhraseMs ?? 55_000,
          minSilenceMs: DICTATION_SILENCE_MS,
          minSpeechMs: DICTATION_MIN_SPEECH_MS,
        });
        const chunks = createAsyncQueue<TranscriptChunk>();
        // requests may overlap (the next phrase is spoken while one is transcribed); their text lands in order
        const requests = new AbortController();
        const cancel = () => requests.abort();
        let order: Promise<void> = Promise.resolve();
        let failure: VoiceError | undefined;
        const send = (phrase: Float32Array): void => {
          if (failure) return; // refused once: no further phrase is posted
          const text = transcribe(phrase, language, requests.signal);
          text.catch(() => {}); // read in order below
          order = order.then(async () => {
            try {
              const value = await text;
              if (value) chunks.push({ text: value, final: true });
            } catch (err) {
              if ((err as { name?: string }).name !== "AbortError") {
                // ends the dictation now, without waiting for the person's next phrase (R-STT-7), and posts nothing
                // more; phrases already sent still land, in order, before the error: one failed request does not throw
                // away the words after it
                if (!failure) {
                  failure = err as VoiceError;
                  const ending = failure;
                  void order.then(() => chunks.fail(ending));
                }
              }
            }
          });
        };
        void (async () => {
          try {
            // `detectPhrases` flushes the phrase in progress when the signal aborts: stopping sends the last words
            for await (const event of detectPhrases(audio, detector, signal)) {
              if (event.type === "speech-end") send(event.audio);
              if (failure) break;
            }
            // the phrases already sent land first (each has its own timeout), then the failure, if any
            await order;
            if (failure) chunks.fail(failure);
            else chunks.end();
          } catch (err) {
            chunks.fail(err);
          }
        })();
        try {
          yield* chunks;
        } finally {
          cancel();
        }
      })();
    },
  };
}
