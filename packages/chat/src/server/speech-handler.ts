/**
 * `/api/speech` as a web-standard function: read-aloud's hosted voice (D30, R-TTS-8). The browser posts one sentence,
 * `{ text, language }`; the handler calls the provider's speech model with the server's key and answers the audio.
 * The key never leaves the server; a missing key or package is named in the server log only (R-MODEL-19), and neither
 * the text nor the audio is ever logged (R-RED-9).
 *
 * Checks, in order: method, cross-site origin, `guard`, the model is set up, the body (JSON, at most 16 KB), the text
 * (non-empty, at most `maxChars`: refused before any provider is called), `beforeProvider`, then the provider.
 */
import { generateSpeech } from "ai";
import { createRedactor, getRedactor, type RedactOptions, type Redactor } from "@webmcp-agents/core/redact";
import type { SpeechModelId } from "../model-ids";
import { describeModelError } from "./model-error";
import {
  maskProviderKeys,
  ModelUnavailableError,
  parseVoiceModelId,
  type ProviderSpeechModel,
  type SpeechModelInstance,
  resolveSpeechModel,
  voiceModelAvailability,
} from "./models";
import { maskedProviderError, VOICE_CALL_TELEMETRY, type VoiceObservability, type VoiceSpanInfo } from "./transcription-handler";
import { isCrossSite, readCappedText } from "./validate";

/** The speech model when neither `model` nor `WEB_AGENTS_SPEECH_MODEL` names one. */
export const DEFAULT_SPEECH_MODEL: SpeechModelId = "openai/gpt-4o-mini-tts";

/** Characters in one request's text: a sentence, with room. Read-aloud sends one sentence (at most 300) at a time. */
export const SPEECH_MAX_CHARS = 1000;

/** The request body's byte cap: the text's limit in the widest UTF-8, plus the JSON around it. */
const BODY_BYTES = 16 * 1024;

/** A BCP 47 tag, loosely: `en`, `es-MX`, `zh-Hant-TW`. */
const LANGUAGE = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8}){0,3}$/;

/** What `beforeProvider` gets besides the request: enough to count a budget, never the text. */
export interface SpeechRequestContext {
  /** Characters to synthesise (what most providers bill by). */
  characters: number;
  /** The language the page asked for, when it sent one. */
  language?: string;
  /** The model id, `<provider>/<model>` (a model instance's own provider and id). */
  model: string;
}

/** Options for {@link createSpeechHandler}. */
export interface SpeechHandlerOptions {
  /**
   * The speech model: a `"<provider>/<model>"` id resolved with the provider's key from `env` (`openai/gpt-4o-mini-tts`,
   * `elevenlabs/eleven_flash_v2_5`, `deepgram/aura-2`, `mistral/voxtral-mini-tts-latest`, `google/…`), or a model
   * instance from a provider package. An id with an unknown provider, or a provider without speech models, throws here,
   * when the handler is created. Default: env `WEB_AGENTS_SPEECH_MODEL` ?? `DEFAULT_SPEECH_MODEL`.
   */
  model?: SpeechModelId | SpeechModelInstance;
  /** The provider's voice (`"alloy"`, an ElevenLabs voice id…). Default: the provider's own default voice. */
  voice?: string;
  /** Instructions for the voice, where the model takes them (OpenAI's `gpt-4o-mini-tts`): "Speak calmly." Default: none. */
  instructions?: string;
  /** Speaking rate, where the provider has one. Default: the provider's. */
  speed?: number;
  /**
   * The audio format to ask for (`"wav"`, `"mp3"`…; names vary by provider). Default: the provider's own, usually MP3.
   * The browser plays any format it can decode; WAV needs no decoding.
   */
  outputFormat?: string;
  /** The most characters one request may carry; a longer text is refused (413) before the provider is called. Default 1000. */
  maxChars?: number;
  /**
   * Runs first; return a Response to refuse (a rate limit per IP or session, a bot check). Cross-site browser requests
   * are already refused.
   */
  guard?: (req: Request) => Promise<Response | undefined> | Response | undefined;
  /**
   * Runs after the request passed every check, right before the provider is called; return a Response to refuse it.
   * The place for a budget of paid calls (characters per day): a request the handler refuses anyway (not configured,
   * malformed, too long) never reaches it, so it never spends the budget. Default: none.
   */
  beforeProvider?: (req: Request, context: SpeechRequestContext) => Promise<Response | undefined> | Response | undefined;
  /** An observability layer (`defineObservability()`): one span per sentence with its model and character count. */
  observability?: VoiceObservability;
  /** Keeps work alive after the response (the span's flush), e.g. Vercel's `waitUntil`. Default: the host's, if any. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Where the provider keys and `WEB_AGENTS_SPEECH_MODEL` come from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /**
   * This handler's redaction rules for what it logs (a provider's error can echo a key): options or a ready `Redactor`.
   * Default: the process's redactor (`getRedactor()` from `@webmcp-agents/core/redact`). The text and the audio are
   * never logged, whatever the rules.
   */
  redact?: RedactOptions | Redactor;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The HTTP status a provider failure is answered with, by its catalog code. */
const STATUS: Record<string, number> = { rate_limited: 429, provider_limit: 429, request_too_large: 413, busy: 503 };

/**
 * Creates the speech endpoint for read-aloud's hosted voice (`createCloudSpeaker` in `@webmcp-agents/voice`).
 *
 * - `GET` → `{ enabled, model, provider, maxChars }`: whether read-aloud is set up (never which key is missing).
 * - `POST { text, language? }` → the audio (`content-type` the provider's, e.g. `audio/mpeg`), or a JSON refusal
 *   `{ error, message? }`: `voice_not_configured` (503), `speech_too_long` (413), `bad_request` (400), `forbidden`
 *   (403, cross-site), a guard's own response, or a provider failure's code (`provider_auth`, `rate_limited`,
 *   `model_unavailable`, `busy`, `unknown`).
 *
 * @example
 * // app/api/speech/route.ts
 * import { createSpeechHandler } from "@webmcp-agents/chat/server";
 * const handler = createSpeechHandler({ model: "openai/gpt-4o-mini-tts", voice: "alloy" });
 * export { handler as GET, handler as POST };
 */
export function createSpeechHandler(opts: SpeechHandlerOptions = {}): (req: Request, ...host: unknown[]) => Promise<Response> {
  const env = opts.env ?? (typeof process === "undefined" ? {} : process.env);
  const instance = typeof opts.model === "object" ? (opts.model as ProviderSpeechModel) : undefined;
  const configured = typeof opts.model === "string" ? opts.model.trim() : env.WEB_AGENTS_SPEECH_MODEL?.trim() || DEFAULT_SPEECH_MODEL;
  // a bad id fails now, at start, with what to write instead
  const parsed = instance ? undefined : parseVoiceModelId(configured, "speech");
  const modelId = instance ? `${instance.provider ?? "custom"}/${instance.modelId ?? "custom"}` : parsed!.id;
  const provider = instance ? (instance.provider ?? "custom") : parsed!.provider;
  const maxChars = Math.max(1, Math.floor(opts.maxChars ?? SPEECH_MAX_CHARS));
  const own = opts.redact === undefined || typeof opts.redact === "function" ? opts.redact : createRedactor(opts.redact);
  const redactor = (): Redactor => own ?? getRedactor();
  const log = (level: "warn" | "error", line: string): void => {
    try {
      console[level](`[web-agents/speech] ${maskProviderKeys(redactor().text(line), env)}`);
    } catch {
      // a log line never fails a request
    }
  };
  const warned = new Set<string>();
  const warnOnce = (line: string): void => {
    if (warned.has(line)) return;
    warned.add(line);
    log("warn", line);
  };

  /** Whether the model can be called: its key is set (an instance always can). The message names the key: logs only. */
  const availability = (): { enabled: boolean; message: string } =>
    instance ? { enabled: true, message: "" } : voiceModelAvailability(modelId, "speech", env);

  const notConfigured = (message: string): Response => {
    warnOnce(`read-aloud is not set up: ${message}`);
    return json({ error: "voice_not_configured" }, 503);
  };

  const flush = (host: readonly unknown[]): void => {
    if (!opts.observability) return;
    const done = opts.observability.flush().catch(() => {});
    const fromHost = (host[0] as { waitUntil?: (p: Promise<unknown>) => void } | undefined)?.waitUntil;
    (opts.waitUntil ?? fromHost)?.(done);
  };

  return async (req, ...host) => {
    // ---------- 1. method, origin, guard ----------
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (isCrossSite(req)) return json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403);
    const blocked = await opts.guard?.(req);
    if (blocked) return blocked;

    const available = availability();
    if (req.method === "GET") {
      // the page probes GET first and never POSTs once it reads `enabled: false`: name the missing key here (once)
      if (!available.enabled) warnOnce(`read-aloud is not set up: ${available.message}`);
      return json({ enabled: available.enabled, model: modelId, provider, maxChars });
    }
    if (!available.enabled) return notConfigured(available.message);

    // ---------- 2. the body: JSON, one text ----------
    if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) {
      return json({ error: "bad_request", message: "Send JSON: { text, language }." }, 415);
    }
    const raw = await readCappedText(req, BODY_BYTES);
    if (raw === null) return json({ error: "speech_too_long", message: `Send at most ${maxChars} characters per request.` }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "bad_request", message: "The body is not JSON." }, 400);
    }
    const { text, language } = (body ?? {}) as { text?: unknown; language?: unknown };
    if (typeof text !== "string" || !text.trim()) return json({ error: "bad_request", message: "`text` must be a non-empty string." }, 400);
    if (language !== undefined && (typeof language !== "string" || !LANGUAGE.test(language))) {
      return json({ error: "bad_request", message: '`language` must be a BCP 47 tag, e.g. "en" or "es-MX".' }, 400);
    }
    // ---------- 3. the length limit, before any provider is called ----------
    const characters = [...text].length;
    if (characters > maxChars) {
      return json({ error: "speech_too_long", message: `The text has ${characters} characters; the limit is ${maxChars}.` }, 413);
    }
    const context: SpeechRequestContext = { characters, model: modelId, ...(language !== undefined && { language }) };

    // ---------- 4. the provider is loadable (a missing package answers as not set up) ----------
    let model: ProviderSpeechModel;
    if (instance) model = instance;
    else {
      try {
        model = (await resolveSpeechModel(modelId, env)).model;
      } catch (err) {
        if (err instanceof ModelUnavailableError) return notConfigured(err.message);
        log("error", `the speech model ${modelId} could not be loaded: ${redactor().error(err)}`);
        return json({ error: "unknown" }, 500);
      }
    }

    // ---------- 5. the app's last word before a paid call (a budget) ----------
    const refused = await opts.beforeProvider?.(req, context);
    if (refused) return refused;

    // ---------- 6. the call: no content on any telemetry, errors masked before a span sees them ----------
    let original: unknown;
    const run = () =>
      generateSpeech({
        model,
        text,
        ...(opts.voice !== undefined && { voice: opts.voice }),
        ...(opts.instructions !== undefined && { instructions: opts.instructions }),
        ...(opts.speed !== undefined && { speed: opts.speed }),
        ...(opts.outputFormat !== undefined && { outputFormat: opts.outputFormat }),
        ...(language !== undefined && { language: language.split("-")[0]!.toLowerCase() }),
        abortSignal: req.signal,
        maxRetries: 1,
        telemetry: VOICE_CALL_TELEMETRY,
      }).catch((err: unknown) => {
        original = err;
        throw maskedProviderError(err, env);
      });
    const info: VoiceSpanInfo = { operation: "speech", model: modelId, provider, characters };
    try {
      const { audio } = await (opts.observability?.voiceSpan ? opts.observability.voiceSpan(info, run, req) : run());
      const bytes = audio.uint8Array;
      return new Response(bytes as Uint8Array<ArrayBuffer>, {
        status: 200,
        headers: { "content-type": audio.mediaType || "application/octet-stream", "cache-control": "no-store", "x-speech-model": modelId },
      });
    } catch (err) {
      if (req.signal.aborted) return new Response(null, { status: 499 });
      // the log line holds the status, the provider's message and its request id, never the text or audio (R-RED-9)
      // the original error carries the status the code is read from; the log line is masked by `log`
      const described = describeModelError(original ?? err, false, redactor());
      log("error", `${modelId} (${characters} characters): ${described.log}`);
      return json({ error: described.code, message: described.sentence }, STATUS[described.code] ?? 502);
    } finally {
      flush(host);
    }
  };
}
