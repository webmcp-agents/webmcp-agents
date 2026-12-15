/**
 * The main thread's side of the on-device speaker: a {@link LocalSpeechBackend} that talks to the speaker's worker.
 * The worker starts on the first `load` (the person's click, or a voice already on the device), never on import. The
 * cache check runs here, on the Cache API, so asking "is it downloaded?" starts nothing.
 */
import type { ChatErrorCode } from "@webmcp-agents/core/internal";
import type { SpeechChunk } from "../../../chat/voice-types";
import { createAssetStore, type AssetStore } from "./assets";
import { abortError, voiceError } from "./codes";
import { type LocalSpeechModelId, SUPERTONIC_BASE_URL, type SupertonicVoice, supertonicFiles } from "./models";
import type { FromSpeakerWorker, ToSpeakerWorker } from "./protocol";
import type { SupertonicDevice } from "./supertonic";

/** One sentence to synthesise. */
export interface LocalSpeechRequest {
  model: LocalSpeechModelId;
  text: string;
  language: string;
  voice: SupertonicVoice;
  steps?: number;
  speed?: number;
}

/**
 * Where an on-device speaker's models run. The default runs them in the package's worker; tests pass their own, so no
 * model is downloaded.
 */
export interface LocalSpeechBackend {
  /** Whether the model and the voice are already on this device (no download needed). Never starts the worker. */
  cached(model: LocalSpeechModelId, voice: SupertonicVoice): Promise<boolean>;
  /** Download (or read from the cache) and open the model and the voice. `onProgress`: 0–1. */
  load(
    model: LocalSpeechModelId,
    voice: SupertonicVoice,
    onProgress: (progress: number) => void,
    signal?: AbortSignal,
  ): Promise<{ device: SupertonicDevice }>;
  /** Speech for one sentence. Rejects with an `AbortError` when `signal` aborts. */
  synthesize(request: LocalSpeechRequest, signal: AbortSignal): Promise<SpeechChunk>;
  /** Stop the worker and release the model. */
  dispose(): void;
}

/** What {@link createWorkerBackend} needs of a `Worker` (a fake one in tests). */
export interface WorkerLike {
  postMessage(message: ToSpeakerWorker): void;
  addEventListener(type: "message", listener: (event: MessageEvent<FromSpeakerWorker>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

/** Options for {@link createWorkerBackend}. */
export interface WorkerBackendOptions {
  /**
   * The speaker's worker. Default: the package's own (`new Worker(new URL("./speaker.worker.js", import.meta.url))`).
   * Pass one when your bundler cannot follow that.
   */
  worker?: WorkerLike | (() => WorkerLike);
  /** Where the cache check looks. Default: the Cache API store the worker writes to. */
  assets?: AssetStore;
}

/** Omit over each member of a union. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/** The package's own worker. */
const defaultWorker = (): WorkerLike =>
  new Worker(new URL("./speaker.worker.ts", import.meta.url), { type: "module", name: "web-agents-speaker" }) as unknown as WorkerLike;

/** Creates the backend over the speaker's worker. */
export function createWorkerBackend(options: WorkerBackendOptions = {}): LocalSpeechBackend {
  const assets = options.assets ?? createAssetStore({ base: SUPERTONIC_BASE_URL });
  let worker: WorkerLike | undefined;
  let nextId = 1;
  const pending = new Map<number, (reply: FromSpeakerWorker) => void>();

  const start = (): WorkerLike => {
    if (worker) return worker;
    const made = options.worker ? (typeof options.worker === "function" ? options.worker() : options.worker) : defaultWorker();
    made.addEventListener("message", (event) => pending.get(event.data.id)?.(event.data));
    made.addEventListener("error", (event) => {
      // the worker could not start (a bundler that did not emit it, a CSP) or crashed: every request in flight fails
      // with why, and the dead worker goes, so the next request starts a fresh one instead of waiting forever
      const message = event.message || "The speech worker failed.";
      if (worker === made) worker = undefined;
      try {
        made.terminate();
      } catch {
        // already gone
      }
      for (const [id, reply] of [...pending]) reply({ id, type: "error", error: message, code: "speech_failed" });
    });
    worker = made;
    return made;
  };

  /** Send a request; `onReply` gets every reply until it returns true (settled). */
  const request = <T>(
    message: WithoutId<ToSpeakerWorker>,
    signal: AbortSignal | undefined,
    onReply: (reply: FromSpeakerWorker, resolve: (value: T) => void) => void,
  ): Promise<T> => {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    const target = start();
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      const done = () => {
        pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
      };
      const onAbort = () => {
        target.postMessage({ id: nextId++, type: "abort", target: id });
        done();
        reject(abortError(signal));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      pending.set(id, (reply) => {
        if (reply.type === "error") {
          done();
          if (reply.name === "AbortError") reject(abortError(signal));
          else reject(voiceError(reply.error, reply.code as ChatErrorCode | undefined));
          return;
        }
        onReply(reply, (value) => {
          done();
          resolve(value);
        });
      });
      target.postMessage({ ...message, id } as ToSpeakerWorker);
    });
  };

  return {
    cached: (_model, voice) => assets.has(supertonicFiles(voice)),
    load: (model, voice, onProgress, signal) =>
      request<{ device: SupertonicDevice }>({ type: "load", model, voice, device: "auto" }, signal, (reply, resolve) => {
        if (reply.type === "progress") onProgress(reply.progress);
        else if (reply.type === "ready") resolve({ device: reply.device });
      }),
    synthesize: (req, signal) =>
      request<SpeechChunk>({ type: "speak", ...req }, signal, (reply, resolve) => {
        if (reply.type === "audio") resolve({ samples: reply.samples, sampleRate: reply.sampleRate, text: req.text });
      }),
    dispose() {
      for (const [id, reply] of [...pending]) reply({ id, type: "error", error: "The operation was aborted.", name: "AbortError" });
      worker?.terminate();
      worker = undefined;
    },
  };
}
