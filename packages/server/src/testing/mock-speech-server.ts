import type { ProviderSpeechModel, ProviderTranscriptionModel } from "../models";

/** What one scripted transcription answers: its text, or a failure the provider would raise. */
export type MockTranscript = string | { error: string; requestId?: string };

/** A transcription model a test scripts: one answer per call (the last repeats), and what it was sent. */
export type MockTranscriptionModel = ProviderTranscriptionModel & {
  /** Every call: the audio's size in bytes, its media type and the provider options (the language hint). */
  readonly calls: readonly { bytes: number; mediaType: string; providerOptions: unknown }[];
};

/**
 * An AI SDK transcription model (`TranscriptionModelV4`) that answers from a script: no key, no network (R-TEST-10).
 * Give it to `createWebMCPAgentServer({ voice: { transcription: { model } } })`, or let {@link mockSpeechServer} do it.
 *
 * @example
 * const model = mockTranscriptionModel(["add two mugs", { error: "Provider overloaded", requestId: "req_1" }]);
 */
export function mockTranscriptionModel(script: readonly MockTranscript[] = ["Hello."]): MockTranscriptionModel {
  const calls: { bytes: number; mediaType: string; providerOptions: unknown }[] = [];
  let i = 0;
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock-transcription",
    calls,
    async doGenerate(options: { audio: Uint8Array | string; mediaType: string; providerOptions?: unknown }) {
      calls.push({
        bytes: typeof options.audio === "string" ? options.audio.length : options.audio.byteLength,
        mediaType: options.mediaType,
        providerOptions: options.providerOptions,
      });
      const step = script[Math.min(i++, script.length - 1)] ?? "";
      if (typeof step !== "string") {
        throw Object.assign(new Error(step.error), {
          name: "AI_APICallError",
          responseHeaders: step.requestId ? { "x-request-id": step.requestId } : {},
        });
      }
      return {
        text: step,
        segments: [],
        language: undefined,
        durationInSeconds: undefined,
        warnings: [],
        response: { timestamp: new Date(), modelId: "mock-transcription" },
      };
    },
  } as unknown as MockTranscriptionModel;
}

/**
 * A phrase of 16-bit PCM WAV, as `createServerTranscriber` sends it: `seconds` of a quiet tone at `sampleRate`
 * (default 16000). For a request a test builds by hand.
 */
export function wavPhrase(seconds: number, sampleRate = 16_000): Uint8Array<ArrayBuffer> {
  const samples = Math.round(seconds * sampleRate);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, text: string) => {
    for (let k = 0; k < text.length; k++) view.setUint8(at + k, text.charCodeAt(k));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let k = 0; k < samples; k++) view.setInt16(44 + k * 2, Math.round(Math.sin((2 * Math.PI * 220 * k) / sampleRate) * 3000), true);
  return bytes;
}

/** Options for {@link transcriptionRequest}. */
export interface TranscriptionRequestOptions {
  /** The phrase's length. Default 1 second. */
  seconds?: number;
  /** The body as is, instead of a generated phrase. */
  body?: BodyInit;
  /** The dictation's language header. Default `"en"`. */
  language?: string;
  /** Default `"audio/wav"`. */
  contentType?: string;
  /** Extra headers (`origin`, `traceparent`). */
  headers?: Record<string, string>;
  /** Default `"http://localhost/api/agents/transcribe"`. */
  url?: string;
}

/** A POST to a transcription endpoint, as the cloud transcriber makes it. */
export function transcriptionRequest(options: TranscriptionRequestOptions = {}): Request {
  return new Request(options.url ?? "http://localhost/api/agents/transcribe", {
    method: "POST",
    headers: { "content-type": options.contentType ?? "audio/wav", "x-web-agents-language": options.language ?? "en", ...options.headers },
    body: options.body ?? wavPhrase(options.seconds ?? 1),
  });
}

/** What one scripted speech call answers: `samples` of a quiet tone (default 2400, 0.1 s at 24 kHz), or a failure. */
export type MockSpeechAnswer = { samples?: number } | { error: string; status?: number; requestId?: string };

/** A speech model a test scripts: one answer per call (the last repeats), and what it was asked to say. */
export type MockSpeechModel = ProviderSpeechModel & {
  /** Every call: the text, the language and the voice it was given. */
  readonly calls: readonly { text: string; language?: string; voice?: string }[];
};

/**
 * An AI SDK speech model (`SpeechModelV4`) that answers 24 kHz WAV from a script: no key, no network (R-TEST-10).
 * Give it to `createWebMCPAgentServer({ voice: { speech: { model } } })`, or let {@link mockSpeechServer} do it.
 *
 * @example
 * const model = mockSpeechModel([{ samples: 4800 }, { error: "Rate limit reached", status: 429 }]);
 */
export function mockSpeechModel(script: readonly MockSpeechAnswer[] = [{}]): MockSpeechModel {
  const calls: { text: string; language?: string; voice?: string }[] = [];
  let i = 0;
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock-speech",
    calls,
    async doGenerate(options: { text: string; language?: string; voice?: string }) {
      calls.push({ text: options.text, language: options.language, voice: options.voice });
      const step = script[Math.min(i++, script.length - 1)] ?? {};
      if ("error" in step) {
        throw Object.assign(new Error(step.error), {
          name: "AI_APICallError",
          statusCode: step.status ?? 500,
          responseHeaders: step.requestId ? { "x-request-id": step.requestId } : {},
        });
      }
      return {
        audio: wavPhrase((step.samples ?? 2400) / 24_000, 24_000),
        warnings: [],
        response: { timestamp: new Date(), modelId: "mock-speech", headers: {} },
      };
    },
  } as unknown as MockSpeechModel;
}

/** Options for {@link speechRequest}. */
export interface SpeechRequestOptions {
  /** The sentence. Default `"Hello."`. */
  text?: string;
  /** Default `"en"`. */
  language?: string;
  /** The body as is, instead of `{ text, language }`. */
  body?: BodyInit;
  /** Default `"application/json"`. */
  contentType?: string;
  /** Extra headers (`origin`, `traceparent`). */
  headers?: Record<string, string>;
  /** Default `"http://localhost/api/agents/speech"`. */
  url?: string;
}

/** A POST to a speech endpoint, as the cloud speaker makes it: one sentence. */
export function speechRequest(options: SpeechRequestOptions = {}): Request {
  return new Request(options.url ?? "http://localhost/api/agents/speech", {
    method: "POST",
    headers: { "content-type": options.contentType ?? "application/json", ...options.headers },
    body: options.body ?? JSON.stringify({ text: options.text ?? "Hello.", language: options.language ?? "en" }),
  });
}

/** Options for {@link mockSpeechServer}. */
export interface MockSpeechServerOptions {
  /** What the transcription model answers, one per phrase (the last repeats). Default `["Hello."]`. */
  transcripts?: readonly MockTranscript[];
  /** Transcription's other options (`voice.transcription`: `maxDurationMs`, `maxBytes`). */
  transcription?: Record<string, unknown>;
  /** What the speech model answers, one per sentence (the last repeats). Default: a tenth of a second of tone. */
  speech?: readonly MockSpeechAnswer[];
  /** Read-aloud's other options (`voice.speech`: `maxChars`, `voice`). */
  speechOptions?: Record<string, unknown>;
  /** Any other `createWebMCPAgentServer` option (`before`, `guard`, `telemetry`, `limits`). */
  server?: Record<string, unknown>;
  /** The server's base path: the manifest there, `/transcribe` and `/speech` under it. Default `"/api/agents"`. */
  endpoint?: string;
}

/** A request the server received: never its audio, only its size. */
export interface MockSpeechServerRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  /** Body bytes. */
  bytes: number;
  /** The status it answered. */
  status: number;
}

/** An in-memory agent server with voice behind a `fetch`: the real server on scripted models. */
export interface MockSpeechServer {
  /** Give it to `createServerTranscriber({ fetch })` (or to the page's agent server). */
  fetch: typeof fetch;
  /** Every request, in order (sizes, never audio). */
  readonly requests: readonly MockSpeechServerRequest[];
  /** The transcription model, with its calls. */
  readonly transcriptionModel: MockTranscriptionModel;
  /** The speech model, with its calls. */
  readonly speechModel: MockSpeechModel;
  /** Hold the next POST (either route) until `release()` is called (a slow provider). */
  hold(): { release(): void };
}

/**
 * A fake agent server for `createServerTranscriber` and `createServerSpeaker`: the real `createWebMCPAgentServer` with
 * `voice.transcription` on `mockTranscriptionModel(transcripts)` and `voice.speech` on `mockSpeechModel(speech)`, no
 * session, reached through `fetch` in memory (R-TEST-10): the manifest at `/api/agents`, the routes under it. Needs
 * `@webmcp-agents/client/chat` and `ai`, loaded on the first request.
 *
 * @example
 * const server = mockSpeechServer({ transcripts: ["Add two mugs.", "Then check out."] });
 * const transcriber = createServerTranscriber({ fetch: server.fetch });
 * const speaker = createServerSpeaker({ fetch: server.fetch }); // server.speechModel.calls: one per sentence
 */
export function mockSpeechServer(options: MockSpeechServerOptions = {}): MockSpeechServer {
  const transcriptionModel = mockTranscriptionModel(options.transcripts);
  const speechModel = mockSpeechModel(options.speech);
  const base = (options.endpoint ?? "/api/agents").replace(/\/+$/, "") || "/";
  const routes = new Set([base, `${base === "/" ? "" : base}/transcribe`, `${base === "/" ? "" : base}/speech`]);
  const requests: MockSpeechServerRequest[] = [];
  const holds: Promise<void>[] = [];
  type Handle = (req: Request) => Promise<Response>;
  let handler: Promise<Handle> | undefined;

  const load = async (): Promise<Handle> => {
    const { createWebMCPAgentServer } = await import("../index");
    const server = createWebMCPAgentServer({
      env: {},
      ...options.server,
      session: false,
      voice: {
        transcription: { ...options.transcription, model: transcriptionModel },
        speech: { ...options.speechOptions, model: speechModel },
      },
    } as never);
    return (req) => server.fetch(req);
  };

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(
      new URL(input instanceof Request ? input.url : String(input), "http://localhost"),
      input instanceof Request ? input : init,
    );
    const bytes = req.method === "GET" || req.method === "HEAD" ? 0 : (await req.clone().arrayBuffer()).byteLength;
    const record: MockSpeechServerRequest = {
      method: req.method,
      url: req.url,
      headers: Object.fromEntries(req.headers),
      bytes,
      status: 0,
    };
    requests.push(record);
    const pathname = new URL(req.url).pathname;
    if (!routes.has(pathname.replace(/\/+$/, "") || "/")) {
      record.status = 404;
      return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
    }
    // a hold is for a provider call: the manifest's GET never waits
    const held = req.method === "POST" ? holds.shift() : undefined;
    if (held) await held;
    handler ??= load();
    const res = await (await handler)(req);
    record.status = res.status;
    return res;
  }) as typeof fetch;

  return {
    fetch: fakeFetch,
    requests,
    transcriptionModel,
    speechModel,
    hold() {
      let release!: () => void;
      holds.push(new Promise<void>((resolve) => (release = resolve)));
      return { release };
    },
  };
}
