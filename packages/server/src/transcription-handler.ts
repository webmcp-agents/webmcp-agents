/**
 * The transcription route (D30): one phrase of 16 kHz WAV in, its text out, through the AI SDK's `transcribe` with the
 * provider key the server holds. The agent server serves it at `<base>/transcribe` with `voice.transcription`;
 * `createServerTranscriber` in `@webmcp-agents/client/voice` posts to it. Never exported from the package.
 */
import { createRedactor, getRedactor, type RedactOptions, type Redactor } from "@webmcp-agents/core/redact";
import { transcribe } from "ai";
import type { TranscriptionModelId } from "@webmcp-agents/core/internal";
import {
  maskProviderKeys,
  ModelUnavailableError,
  type ProviderTranscriptionModel,
  type TranscriptionModelInstance,
  parseVoiceModelId,
  resolveTranscriptionModel,
  voiceModelAvailability,
} from "./models";
import { voiceFailure } from "./model-error";
import { isCrossSite } from "./validate";

/** The header that carries the dictation's language (BCP 47); `createServerTranscriber` sets it. */
export const TRANSCRIPTION_LANGUAGE_HEADER = "x-web-agents-language";

/** The model a transcription endpoint uses when none is named (and `WEB_AGENTS_TRANSCRIPTION_MODEL` is not set). */
export const DEFAULT_TRANSCRIPTION_MODEL: TranscriptionModelId = "openai/gpt-4o-mini-transcribe";

/** The limits a phrase must stay under (D30). */
export const TRANSCRIPTION_LIMITS = {
  /** Longest phrase, in ms. */
  durationMs: 60_000,
  /** Largest body, in bytes (60 s of 16 kHz 16-bit mono is 1.9 MB). */
  bytes: 2_000_000,
} as const;

/**
 * What one voice request's span records (R-RED-9): never audio, never text. `operation`: `"transcription"` here,
 * `"speech"` for `createSpeechHandler`.
 */
export interface VoiceSpanInfo {
  operation: "transcription" | "speech";
  /** The model id, `<provider>/<model>`. */
  model: string;
  /** The provider's id (`openai`, `elevenlabs`…). */
  provider: string;
  /** Audio bytes received or sent. */
  bytes?: number;
  /** Audio length, in ms. */
  durationMs?: number;
  /** Characters of text sent to be spoken (speech only): a count, never the text. */
  characters?: number;
}

/**
 * The slice of an observability layer a voice endpoint uses: `defineObservability()` from
 * `@webmcp-agents/server` has it. Without `voiceSpan` (an older layer), nothing is recorded.
 */
export interface VoiceObservability {
  /** Run `fn` inside a span for one voice request; the span records `info` and the outcome, nothing else. */
  voiceSpan?<T>(info: VoiceSpanInfo, fn: () => Promise<T>, request: Request): Promise<T>;
  /** Send buffered spans; handed to the host's `waitUntil`. */
  flush(): Promise<void>;
}

/** What `beforeProvider` knows of the phrase it may refuse: its size and length, never the audio. */
export interface VoicePhraseInfo {
  /** The model id, `<provider>/<model>`. */
  model: string;
  /** Body size, in bytes. */
  bytes: number;
  /** Length, in ms. */
  durationMs: number;
  /** The dictation's language, when the page sent one. */
  language?: string;
}

/**
 * The AI SDK `telemetry` setting of a voice call (R-RED-8, R-RED-9): with no setting, `transcribe` / `generateSpeech`
 * hand the app's registered integrations (`registerTelemetry`) the call with content recorded, so every transcript or
 * spoken text would land on the app's spans. These flags reach every integration of the call; spans and timings stay.
 */
export const VOICE_CALL_TELEMETRY = { recordInputs: false, recordOutputs: false } as const;

/**
 * A provider error with every provider key in its message masked (`maskProviderKeys`), before it reaches a span or a
 * log: some providers echo the key back. Keeps the name (`AbortError`) and the response headers (the request id).
 */
export function maskedProviderError(err: unknown, env: Record<string, string | undefined>): Error {
  const source = err as { name?: string; message?: string; responseHeaders?: Record<string, string> } | null;
  const masked = new Error(maskProviderKeys(String(source?.message ?? err), env));
  if (source?.name) masked.name = source.name;
  if (source?.responseHeaders) (masked as { responseHeaders?: Record<string, string> }).responseHeaders = source.responseHeaders;
  return masked;
}

/** Options for {@link createTranscriptionHandler}. */
export interface TranscriptionHandlerOptions {
  /**
   * A `"<provider>/<model>"` id (`elevenlabs/scribe_v2`, `deepgram/nova-3`, `openai/gpt-4o-transcribe`,
   * `groq/whisper-large-v3-turbo`, `mistral/voxtral-mini-transcribe-latest`, `google/gemini-3.5-transcribe`) resolved
   * with the provider's key from `env`, or a transcription model instance. Default: env
   * `WEB_AGENTS_TRANSCRIPTION_MODEL`, else `"openai/gpt-4o-mini-transcribe"`. A malformed id throws here, at start.
   */
  model?: TranscriptionModelId | TranscriptionModelInstance;
  /** Where the provider keys come from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /**
   * Runs first; return a Response to refuse the request (rate limits per IP, a session check). A public deployment
   * needs one, as the chat endpoint does: every phrase is a paid provider call.
   */
  guard?: (req: Request) => Promise<Response | undefined> | Response | undefined;
  /**
   * Runs after the phrase passed every check, right before the provider is called; return a Response to refuse it.
   * The place for a budget of paid calls (as the chat handler's `beforeModel`): a request the handler refuses anyway
   * (wrong type, too long, not configured) never reaches it, so it never spends the budget.
   */
  beforeProvider?: (req: Request, phrase: VoicePhraseInfo) => Promise<Response | undefined> | Response | undefined;
  /** Longest phrase, in ms; a longer one is refused with 413 `voice_too_long`. Default 60000. */
  maxDurationMs?: number;
  /** Largest body, in bytes; a larger one is refused with 413 `voice_too_large`. Default 2000000. */
  maxBytes?: number;
  /** Provider options passed to `transcribe`, merged over the language hint the handler sets. */
  providerOptions?: Record<string, Record<string, unknown>>;
  /** An observability layer (`defineObservability()`): one span per phrase with its model, size and duration. */
  observability?: VoiceObservability;
  /** Keeps work alive after the response (the span's flush), e.g. Vercel's `waitUntil`. Default: none. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /**
   * This handler's redaction rules for what it logs (a provider's error can echo a key): options or a ready `Redactor`.
   * Default: the process's redactor (`getRedactor()` from `@webmcp-agents/core/redact`). The audio and its text are
   * never logged either way.
   */
  redact?: RedactOptions | Redactor;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Reads at most `max` bytes; null when the body is larger. */
async function readCapped(req: Request, max: number): Promise<Uint8Array | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

/** A WAV file's PCM format and duration, or null when it is not a PCM WAV. Walks the chunks (a `LIST` may come first). */
export function readWavHeader(
  bytes: Uint8Array,
): { sampleRate: number; channels: number; bitsPerSample: number; durationMs: number } | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let at = 12;
  let format: { sampleRate: number; channels: number; bitsPerSample: number } | undefined;
  while (at + 8 <= bytes.byteLength) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt ") {
      if (view.getUint16(at + 8, true) !== 1) return null; // PCM only
      format = {
        channels: view.getUint16(at + 10, true),
        sampleRate: view.getUint32(at + 12, true),
        bitsPerSample: view.getUint16(at + 22, true),
      };
    } else if (id === "data") {
      if (!format || !format.sampleRate || !format.channels || !format.bitsPerSample) return null;
      const length = Math.min(size, bytes.byteLength - at - 8);
      const durationMs = (length / (format.sampleRate * format.channels * (format.bitsPerSample / 8))) * 1000;
      return { ...format, durationMs: Math.round(durationMs) };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** The request id a provider's error carries (its response headers), for the server log. */
function requestIdOf(err: unknown): string | undefined {
  const headers = (err as { responseHeaders?: Record<string, string> } | null)?.responseHeaders;
  if (!headers) return undefined;
  return headers["x-request-id"] ?? headers["request-id"] ?? headers["x-amzn-requestid"] ?? headers["dg-request-id"];
}

/** The language hint in each provider's own option, keyed by provider (unknown keys are ignored by the others). */
function languageOptions(language: string | undefined): Record<string, Record<string, unknown>> {
  if (!language) return {};
  const primary = language.split("-")[0]!.toLowerCase();
  if (!/^[a-z]{2,3}$/.test(primary)) return {};
  return {
    openai: { language: primary },
    groq: { language: primary },
    mistral: { language: primary },
    elevenlabs: { languageCode: primary },
    deepgram: { language: primary },
  };
}

/**
 * The transcription endpoint (D30). GET says whether it is configured (`{ enabled, model, provider, maxDurationMs,
 * maxBytes }`, no variable names); POST takes one phrase (`content-type: audio/wav`, PCM, the language in the
 * `x-web-agents-language` header) and answers `{ text, durationMs }`.
 *
 * Refusals, as JSON `{ error }`: 403 `forbidden` (cross-site), 405, 415 `bad_request` (not `audio/wav`), 400
 * `bad_request` (not a PCM WAV, or empty), 413 `voice_too_large` / `voice_too_long`, 503 `voice_not_configured` (the
 * key or the provider's package is missing: the server log names it, the response never does, R-MODEL-19), a
 * provider failure (`voiceFailure`: 424 `provider_auth` when it refused the server's key, 429 `provider_limit` /
 * `rate_limited`, else 502 `voice_failed` or `model_unavailable`; the log holds its message and request id, never
 * audio or text, R-RED-9), and whatever `guard` answers.
 */
export function createTranscriptionHandler(
  opts: TranscriptionHandlerOptions = {},
): (req: Request, ...host: unknown[]) => Promise<Response> {
  const env = opts.env ?? (typeof process === "undefined" ? {} : process.env);
  const instance = typeof opts.model === "object" ? (opts.model as ProviderTranscriptionModel) : undefined;
  const configured =
    typeof opts.model === "string" ? opts.model.trim() : env.WEB_AGENTS_TRANSCRIPTION_MODEL?.trim() || DEFAULT_TRANSCRIPTION_MODEL;
  // a bad id fails at start, not on the first phrase
  const modelId = instance ? `${instance.provider}/${instance.modelId}` : parseVoiceModelId(configured, "transcription").id;
  const maxDurationMs = opts.maxDurationMs ?? TRANSCRIPTION_LIMITS.durationMs;
  const maxBytes = opts.maxBytes ?? TRANSCRIPTION_LIMITS.bytes;
  const own = opts.redact === undefined || typeof opts.redact === "function" ? opts.redact : createRedactor(opts.redact);
  const redactor = (): Redactor => own ?? getRedactor();
  /** A log line as it may be written: the redactor's rules, then every provider key masked. */
  const clean = (line: string): string => maskProviderKeys(redactor().text(line), env);
  const logged = new Set<string>();
  /** A server log line, once per message, keys masked. */
  const logOnce = (line: string, level: "warn" | "error" = "warn"): void => {
    if (logged.has(line)) return;
    logged.add(line);
    console[level](`[web-agents/transcription] ${clean(line)}`);
  };
  const availability = () =>
    instance ? { enabled: true, provider: instance.provider, message: "" } : voiceModelAvailability(modelId, "transcription", env);
  const flush = (host: readonly unknown[]): void => {
    if (!opts.observability) return;
    const done = opts.observability.flush().catch(() => {});
    const fromHost = (host[0] as { waitUntil?: (p: Promise<unknown>) => void } | undefined)?.waitUntil;
    (opts.waitUntil ?? fromHost)?.(done);
  };

  return async (req, ...host) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (isCrossSite(req)) return json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403);
    const blocked = await opts.guard?.(req);
    if (blocked) return blocked;
    const available = availability();
    if (req.method === "GET") {
      // the page probes GET first and never POSTs once it reads `enabled: false`: name the missing key here (once)
      if (!available.enabled) logOnce(`transcription is off: ${available.message}`);
      return json({ enabled: available.enabled, model: modelId, provider: available.provider, maxDurationMs, maxBytes });
    }

    // ---------- 1. configured: the key is named in the log only ----------
    if (!available.enabled) {
      logOnce(`transcription is off: ${available.message}`);
      return json({ error: "voice_not_configured" }, 503);
    }
    // ---------- 2. the body: a PCM WAV within the limits ----------
    if (!req.headers.get("content-type")?.toLowerCase().includes("audio/wav"))
      return json({ error: "bad_request", message: "Send one phrase as audio/wav." }, 415);
    const audio = await readCapped(req, maxBytes);
    if (audio === null) return json({ error: "voice_too_large", message: `A phrase may be at most ${maxBytes} bytes.` }, 413);
    const wav = readWavHeader(audio);
    if (!wav) return json({ error: "bad_request", message: "The body is not a PCM WAV file." }, 400);
    if (wav.durationMs > maxDurationMs)
      return json({ error: "voice_too_long", message: `A phrase may be at most ${Math.round(maxDurationMs / 1000)} seconds.` }, 413);
    if (wav.durationMs === 0) return json({ text: "", durationMs: 0 });

    // ---------- 3. the provider ----------
    let model: ProviderTranscriptionModel;
    let provider: string;
    try {
      ({ model, provider } = instance ? { model: instance, provider: instance.provider } : await resolveTranscriptionModel(modelId, env));
    } catch (err) {
      if (err instanceof ModelUnavailableError) {
        logOnce(`transcription is off: ${err.message}`);
        return json({ error: "voice_not_configured" }, 503);
      }
      throw err;
    }
    // a language tag, or none (`"auto"`, missing, malformed): the provider detects it
    const sent = req.headers.get(TRANSCRIPTION_LANGUAGE_HEADER)?.trim();
    const language = sent && /^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(sent) ? sent : undefined;
    // ---------- 4. the app's last word before a paid call (a budget) ----------
    const refused = await opts.beforeProvider?.(req, { model: modelId, bytes: audio.byteLength, durationMs: wav.durationMs, language });
    if (refused) return refused;
    let original: unknown;
    const run = () =>
      transcribe({
        model,
        audio,
        abortSignal: req.signal,
        // one retry, as speech: the page times a phrase out at 20 s and tries once more itself
        maxRetries: 1,
        providerOptions: { ...languageOptions(language), ...opts.providerOptions } as never,
        telemetry: VOICE_CALL_TELEMETRY,
      }).catch((err: unknown) => {
        original = err;
        // masked before the span records it
        throw maskedProviderError(err, env);
      });
    const info: VoiceSpanInfo = {
      operation: "transcription",
      model: modelId,
      provider,
      bytes: audio.byteLength,
      durationMs: wav.durationMs,
    };
    try {
      const result = await (opts.observability?.voiceSpan ? opts.observability.voiceSpan(info, run, req) : run());
      return json({ text: result.text, durationMs: wav.durationMs });
    } catch (err) {
      if ((err as { name?: string }).name === "AbortError") return json({ error: "aborted" }, 499);
      // the provider's message and request id, never the audio or any text of it (R-RED-9)
      const id = requestIdOf(err);
      console.error(
        `[web-agents/transcription] ${modelId} failed: ${clean(String((err as Error)?.message ?? err))}${id ? ` (request id ${id})` : ""}`,
      );
      // the original error carries the status the code is read from (a refused key: provider_auth, 424)
      const failure = voiceFailure(original ?? err, redactor());
      return json({ error: failure.code }, failure.status);
    } finally {
      flush(host);
    }
  };
}
