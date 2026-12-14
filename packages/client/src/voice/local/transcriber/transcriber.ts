/**
 * The on-device transcriber on the main thread: a `Transcriber` that talks to the model worker. The worker starts when
 * the chat first subscribes (a cache check, no download) and loads the model only in `prepare()`, the person's click.
 */
import type { AdapterStatus, ChatErrorCode, ModelChoice } from "@webmcp-agents/core/internal";
import type { Transcriber, TranscriptChunk, VoiceError } from "../../../chat/voice-types";
import { openMicrophone } from "../../audio/capture";
import { createAsyncQueue } from "../../audio/queue";
import {
  DEFAULT_TRANSCRIBER_MODEL,
  LOCAL_TRANSCRIBER_MODELS,
  type LocalTranscriberModel,
  type LocalTranscriberModelInfo,
  transcriberModel,
} from "./models";
import type { Device, FromWorker, ModelSpec, ToWorker } from "./protocol";

/** Options for {@link createLocalTranscriber}. */
export interface LocalTranscriberOptions {
  /**
   * The model to start with, by name. Default `"whisper-base"`. `"moonshine-tiny-ar"` is used only when named here or
   * in `models`: no default and no automatic choice selects it (its license limits commercial use).
   */
  model?: LocalTranscriberModel;
  /**
   * The models the person may pick from in the chat, with each one's size and whether it is on the device. Default:
   * just `model`. `"voxtral-realtime"` is left out of the list where there is no WebGPU. The person's last pick is
   * remembered per browser (localStorage `web-agents:local-transcriber:choice`).
   */
  models?: readonly LocalTranscriberModel[];
  /**
   * The model worker. Default: the package's own (`new Worker(new URL("./transcriber.worker.js", import.meta.url))`).
   * Pass one when your bundler cannot follow that URL, or a stand-in in tests.
   */
  worker?: Worker | (() => Worker);
  /** Shown when the chat names the transcriber. Default: the selected model's name ("Whisper base"). */
  label?: string;
}

/** How long a cache check may take before the model counts as not cached (it must never hold the chat's status). */
export const TRANSCRIBER_CACHE_CHECK_MS = 4000;
const CHOICE_KEY = "web-agents:local-transcriber:choice";
/** Models above this need a device that reports 8 GB of memory (Voxtral). */
const LARGE_MODEL_BYTES = 650_000_000;

/** A `VoiceError` with a catalog code. */
const voiceError = (message: string, code: ChatErrorCode, name?: string): VoiceError =>
  Object.assign(new Error(message), { code, ...(name && { name }) });

/** localStorage that never throws: it only remembers a choice. */
const choice = {
  get(): string | null {
    try {
      return localStorage.getItem(CHOICE_KEY);
    } catch {
      return null;
    }
  },
  set(model: string): void {
    try {
      localStorage.setItem(CHOICE_KEY, model);
    } catch {
      // the model still switched; the next visit starts from the default
    }
  },
};

/** WebGPU when there is an adapter. */
async function detectDevice(): Promise<Device> {
  try {
    const gpu = (globalThis.navigator as { gpu?: { requestAdapter(): Promise<unknown | null> } } | undefined)?.gpu;
    return gpu && (await gpu.requestAdapter()) ? "webgpu" : "wasm";
  } catch {
    return "wasm";
  }
}

/** Whether `languages` covers `language` (primary subtags: `"es"` covers `"es-ES"`). */
const speaks = (languages: readonly string[], language: string): boolean => languages.includes(language.split("-")[0]!.toLowerCase());

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/**
 * Speech to text on the person's device (D29): Whisper base by default, Whisper small, Moonshine base (English),
 * Moonshine tiny Arabic (by name only) or Voxtral Realtime (WebGPU only), run with transformers.js in a Web Worker.
 * Phrases are cut by Silero VAD in the same worker. Audio and text never leave the device (R-STT-6): the only network
 * request is the model download, after the person agrees in the chat's download card.
 *
 * Import it from `@webmcp-agents/client/voice/local` (transformers.js is an optional peer loaded only in the worker). Apps
 * need `optimizeDeps.exclude: ["@webmcp-agents/client/voice", "@huggingface/transformers"]` and `worker: { format: "es" }`.
 *
 * @example
 * import { createLocalTranscriber } from "@webmcp-agents/client/voice/local";
 * <AgentChat transcriber={createLocalTranscriber({ models: ["whisper-base", "whisper-small"] })} />
 */
export function createLocalTranscriber(options: LocalTranscriberOptions = {}): Transcriber & {
  /** The selected model's name. */
  readonly model: LocalTranscriberModel;
} {
  // ---------- 1. which models ----------
  const named = [...(options.model ? [options.model] : []), ...(options.models ?? [])];
  for (const name of named) {
    if (!transcriberModel(name))
      throw new TypeError(
        `Unknown on-device transcription model "${name}". Use one of: ${Object.keys(LOCAL_TRANSCRIBER_MODELS).join(", ")}.`,
      );
  }
  const offered: readonly LocalTranscriberModel[] = options.models?.length
    ? [...new Set([...(options.model ? [options.model] : []), ...options.models])]
    : [options.model ?? DEFAULT_TRANSCRIBER_MODEL];
  const remembered = choice.get() as LocalTranscriberModel | null;
  // never a by-name-only model unless the app named it as `model` (a list only offers it to the person)
  const fallback = offered.find((m) => !transcriberModel(m)!.byNameOnly) ?? offered[0]!;
  let selected: LocalTranscriberModel = options.model ?? (remembered && offered.includes(remembered) ? remembered : fallback);
  const info = (m: LocalTranscriberModel = selected): LocalTranscriberModelInfo => transcriberModel(m)!;
  const spec = (m: LocalTranscriberModel = selected): ModelSpec => {
    const i = info(m);
    return { repo: i.repo, dtype: i.dtype, runtime: i.runtime, takesLanguage: i.takesLanguage };
  };

  // ---------- 2. state ----------
  let device: Device | null = null;
  let language: string | undefined;
  const cachedAt = new Map<LocalTranscriberModel, boolean>();
  type Phase =
    | { kind: "idle" }
    | { kind: "downloading"; progress: number }
    | { kind: "loading"; progress: number }
    | { kind: "ready" }
    | { kind: "error"; error: string };
  let phase: Phase = { kind: "idle" };
  let everLoaded = false;
  let listening = false;
  let checked: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  let current: AdapterStatus = { state: "needs-download", bytes: info().bytes };
  let currentKey = "";

  /** The status, recomputed and kept as the same object until it changes. */
  const compute = (): AdapterStatus => {
    const i = info();
    let next: AdapterStatus;
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined")
      next = {
        state: "unavailable",
        reason: "This browser can't run speech models (no Web Workers or WebAssembly).",
        code: "voice_unavailable",
      };
    else if (i.webgpuOnly && device === "wasm")
      next = { state: "unavailable", reason: `${i.label} needs WebGPU, which this browser doesn't have.`, code: "voice_needs_webgpu" };
    else if (i.bytes > LARGE_MODEL_BYTES && tooLittleMemory())
      next = { state: "unavailable", reason: `${i.label} needs a device with 8 GB of memory.`, code: "voice_unavailable" };
    else if (language && !speaks(i.languages, language))
      next = { state: "unavailable", reason: `${i.label} doesn't recognise "${language}".`, code: "voice_language_unsupported" };
    else if (phase.kind === "ready") next = { state: "ready" };
    else if (phase.kind === "downloading") next = { state: "downloading", progress: phase.progress };
    else if (phase.kind === "loading") next = { state: "loading", progress: phase.progress };
    else if (phase.kind === "error") next = { state: "error", error: phase.error };
    else
      next = {
        state: "needs-download",
        bytes: i.bytes,
        ...(device === "wasm" && { note: "No WebGPU here: the model runs on the CPU, more slowly." }),
      };
    const key = JSON.stringify(next);
    if (key !== currentKey) {
      currentKey = key;
      current = next;
    }
    return current;
  };
  compute();
  const notify = (): void => {
    compute();
    for (const listener of [...listeners]) listener();
  };

  // ---------- 3. the worker ----------
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, (m: FromWorker) => void>();
  const spawn = (): Worker => {
    if (worker) return worker;
    const w =
      typeof options.worker === "function"
        ? options.worker()
        : (options.worker ??
          new Worker(new URL("./transcriber.worker.ts", import.meta.url), { type: "module", name: "web-agents-transcriber" }));
    w.addEventListener("message", (e: MessageEvent<FromWorker>) => pending.get(e.data.id)?.(e.data));
    w.addEventListener("error", (e) => {
      const handles = [...pending.values()];
      pending.clear(); // they get the crash, not terminate's abort
      terminate();
      for (const handle of handles) handle({ id: -1, type: "error", error: e.message || "The speech model worker crashed." });
    });
    worker = w;
    return w;
  };
  const send = (msg: WithoutId<ToWorker>, onMessage?: (m: FromWorker) => void, transfer?: Transferable[]): number => {
    const id = nextId++;
    if (onMessage) pending.set(id, onMessage);
    spawn().postMessage({ ...msg, id } as ToWorker, transfer ?? []);
    return id;
  };
  const post = (msg: ToWorker, transfer?: Transferable[]): void => worker?.postMessage(msg, transfer ?? []);
  /**
   * Stops the worker. Every request still waiting on it is settled with an abort (a download `prepare()` rejects,
   * a dictation ends): a model switched mid-download never leaves a promise pending.
   */
  const terminate = (): void => {
    worker?.terminate();
    worker = null;
    const handles = [...pending.values()];
    pending.clear();
    if (phase.kind !== "error") phase = { kind: "idle" };
    for (const handle of handles) handle({ id: -1, type: "error", error: "The speech model was stopped.", name: "AbortError" });
  };
  // a page kept in the back/forward cache would keep the model in GPU memory: free it (it reloads from the cache)
  if (typeof addEventListener === "function")
    addEventListener("pagehide", () => {
      if (!worker) return;
      terminate();
      notify();
    });

  /** Whether the model's files are all cached; any failure, or no answer in time, is "not cached". */
  const isCached = (m: LocalTranscriberModel, on: Device): Promise<boolean> =>
    new Promise((resolve) => {
      let done = false;
      const settle = (value: boolean): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending.delete(id);
        cachedAt.set(m, value);
        resolve(value);
      };
      const timer = setTimeout(() => settle(false), TRANSCRIBER_CACHE_CHECK_MS);
      const id = send({ type: "cached?", model: spec(m), device: on }, (msg) => settle(msg.type === "cached" ? msg.value : false));
    });

  /** The device, then every offered model's cache state (cheap lookups, no download). Once. */
  const check = (): Promise<void> => {
    checked ??= (async () => {
      device = await detectDevice();
      notify();
      if (typeof Worker === "undefined") return;
      await Promise.all(offered.filter((m) => !(info(m).webgpuOnly && device === "wasm")).map((m) => isCached(m, device!)));
      notify();
    })().catch(() => {});
    return checked;
  };

  // ---------- 4. the transcriber ----------
  const transcriber = {
    id: "local-transcriber",
    get label() {
      return options.label ?? info().label;
    },
    get languages() {
      return info().languages;
    },
    get model() {
      return selected;
    },

    status: () => current,

    subscribe(listener: () => void) {
      listeners.add(listener);
      void check();
      return () => listeners.delete(listener);
    },

    setLanguage(next: string) {
      if (next === language) return;
      language = next;
      notify();
    },

    async prepare(signal?: AbortSignal) {
      await check();
      const status = compute();
      if (status.state === "ready") return;
      if (status.state === "unavailable") throw voiceError(status.reason, status.code ?? "voice_unavailable");
      if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
      const fromDisk = cachedAt.get(selected) === true;
      const before = phase;
      phase = fromDisk ? { kind: "loading", progress: 0 } : { kind: "downloading", progress: 0 };
      notify();
      const model = selected;
      await new Promise<void>((resolve, reject) => {
        const onAbort = (): void => {
          terminate(); // stops the download; a partial cache entry is fetched again next time
          phase = before.kind === "error" ? { kind: "idle" } : before;
          notify();
          reject(new DOMException("Download cancelled", "AbortError"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        const id = send({ type: "init", model: spec(model), device: device ?? "wasm", bytes: info(model).bytes }, (m) => {
          if (m.type === "progress") {
            phase = fromDisk ? { kind: "loading", progress: m.progress } : { kind: "downloading", progress: m.progress };
            notify();
          } else if (m.type === "ready") {
            pending.delete(id);
            signal?.removeEventListener("abort", onAbort);
            phase = { kind: "ready" };
            everLoaded = true;
            cachedAt.set(model, true);
            void navigator.storage?.persist?.().catch(() => {}); // keep the model when the browser clears storage
            notify();
            resolve();
          } else if (m.type === "error" && m.name === "AbortError" && m.id === -1) {
            // the worker was stopped under the download (another model chosen, the page hidden, dispose)
            signal?.removeEventListener("abort", onAbort);
            if (phase.kind !== "error") phase = { kind: "idle" };
            reject(new DOMException("Download cancelled", "AbortError"));
          } else if (m.type === "error") {
            pending.delete(id);
            signal?.removeEventListener("abort", onAbort);
            terminate();
            const error = /bad_alloc|out of memory|Aborted\(/i.test(m.error)
              ? "This device doesn't have enough memory for the speech model. Try a smaller model."
              : m.error;
            phase = { kind: "error", error };
            notify();
            reject(voiceError(error, "voice_failed"));
          }
        });
      });
    },

    models(): readonly ModelChoice[] {
      return offered
        .filter((m) => !(info(m).webgpuOnly && device === "wasm"))
        .map((m) => ({
          id: m,
          label: info(m).label,
          brief: info(m).brief,
          bytes: info(m).bytes,
          cached: cachedAt.get(m),
          recommended: m === DEFAULT_TRANSCRIBER_MODEL,
          selected: m === selected,
        }));
    },

    async selectModel(id: string) {
      if (!offered.includes(id as LocalTranscriberModel))
        throw new Error(`Unknown model "${id}": offer it in createLocalTranscriber({ models }) first.`);
      if (listening) throw voiceError("Stop dictating before switching speech models.", "busy");
      if (id === selected) return;
      if (worker) post({ id: nextId++, type: "dispose" });
      terminate(); // frees the old model before the new one is even checked
      phase = { kind: "idle" };
      everLoaded = false;
      selected = id as LocalTranscriberModel;
      choice.set(id);
      notify();
    },

    openMicrophone: (request?: { deviceId?: string; signal?: AbortSignal }) => openMicrophone(request),

    listen({ audio, language: lang, signal }: { audio: AsyncIterable<Float32Array>; language: string; signal: AbortSignal }) {
      return (async function* (): AsyncGenerator<TranscriptChunk> {
        if (!speaks(info().languages, lang)) throw voiceError(`${info().label} doesn't recognise "${lang}".`, "voice_language_unsupported");
        // freed on pagehide (back/forward cache): the person already chose it, and it reloads from the cache
        if (phase.kind !== "ready" && everLoaded) await transcriber.prepare(signal);
        if (phase.kind !== "ready") throw voiceError("The speech model isn't loaded yet: download it first.", "voice_failed");
        listening = true;
        const chunks = createAsyncQueue<TranscriptChunk>();
        const id = send({ type: "start", language: lang }, (m) => {
          if (m.type === "partial") chunks.push({ text: m.text, final: false });
          else if (m.type === "final") chunks.push({ text: m.text, final: true });
          else if (m.type === "ended") {
            pending.delete(id);
            chunks.end();
          } else if (m.type === "error") {
            pending.delete(id);
            chunks.fail(voiceError(m.error, "voice_failed", m.name));
          }
        });
        let finished = false;
        const finish = (): void => {
          if (finished) return;
          finished = true;
          post({ id, type: "finish" });
        };
        signal.addEventListener("abort", finish, { once: true });
        // the audio goes to the worker as it comes, until the person stops or the capture ends
        void (async () => {
          try {
            for await (const frame of audio) {
              if (finished || signal.aborted) break;
              const copy = frame.slice(); // transfer a copy: the capture may reuse its buffer
              post({ id, type: "audio", samples: copy }, [copy.buffer]);
            }
          } finally {
            finish();
          }
        })().catch(() => {});
        try {
          yield* chunks;
        } finally {
          listening = false;
          signal.removeEventListener("abort", finish);
          finish();
        }
      })();
    },

    /** Free the model and the worker. */
    dispose() {
      terminate();
      notify();
    },
  };
  return transcriber;
}

/** `navigator.deviceMemory` (Chromium, at most 8) below 8 GB. Without it, nothing is refused. */
function tooLittleMemory(): boolean {
  const gb = (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory;
  return gb !== undefined && gb < 8;
}
