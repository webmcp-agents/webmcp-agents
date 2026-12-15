/**
 * The transcriber inside the worker: load the voice detector and the model (progress as one 0–1 number), then turn a
 * dictation's audio into text. Whisper and Moonshine transcribe each phrase when the detector says it ended; Voxtral
 * writes text while the audio arrives. Pure apart from the injected kit, so it is tested without a model (D40).
 */
import { createAsyncQueue } from "../../audio/queue";
import { createVoiceDetector, type VoiceDetector } from "../../vad/detector";
import type { VadModel } from "../../vad/model";
import type { Device, ModelSpec } from "./protocol";
import type { VoxtralStream } from "./voxtral";

/** transformers.js' automatic-speech-recognition pipeline, as the engine calls it. */
export interface AsrPipeline {
  (audio: Float32Array, options: Record<string, unknown>): Promise<{ text: string } | readonly { text: string }[]>;
  dispose?(): Promise<unknown> | unknown;
}

/** Options every model load gets. `progress_callback` receives transformers.js' progress events. */
export interface ModelLoadOptions {
  device: Device;
  dtype: ModelSpec["dtype"];
  progress_callback(info: unknown): void;
}

/** What the engine needs from transformers.js; injected so tests run it with fakes and download nothing. */
export interface TranscriberKit {
  /** `pipeline("automatic-speech-recognition", repo, options)`: Whisper and Moonshine. */
  loadAsr(repo: string, options: ModelLoadOptions): Promise<AsrPipeline>;
  /** Voxtral Realtime's model and processor, as one streaming runner (`createVoxtralStream`). */
  loadVoxtral(repo: string, options: ModelLoadOptions): Promise<VoxtralStream & { dispose?(): Promise<unknown> | unknown }>;
  /** The phrase detector's model (Silero through transformers.js in the worker). */
  loadVad(options: { onProgress?(progress: number): void }): Promise<VadModel>;
  /** Whether every file of the model and of the detector is in the browser cache. Omitted: unknown, not cached. */
  isCached?(model: ModelSpec, device: Device): Promise<boolean>;
}

/** What a dictation reports. */
export type DictationEvent = { type: "partial"; text: string } | { type: "final"; text: string };

/** One dictation in progress. */
export interface Dictation {
  /** 16 kHz mono samples, any length. */
  push(samples: Float32Array): void;
  /** No more audio: the phrase in progress is transcribed (a final chunk), then it resolves. */
  finish(): Promise<void>;
}

/** Whisper's window: a phrase is cut there (the detector starts a new one). */
const MAX_PHRASE_MS = 30_000;

/** The text of a pipeline result. */
const textOf = (out: { text: string } | readonly { text: string }[]): string =>
  (Array.isArray(out) ? out.map((o) => o.text).join(" ") : (out as { text: string }).text).trim();

/** One model and its detector, in one worker. Dictations run one at a time. */
export class TranscriberEngine {
  #asr: AsrPipeline | null = null;
  #voxtral: (VoxtralStream & { dispose?(): Promise<unknown> | unknown }) | null = null;
  #vad: VadModel | null = null;
  #spec: ModelSpec | null = null;

  constructor(private readonly kit: () => Promise<TranscriberKit>) {}

  /** Load the detector and the model; `onProgress` gets 0–1 across the model's files. */
  async init(spec: ModelSpec, device: Device, onProgress: (p: number) => void, expectedBytes = 0): Promise<void> {
    const kit = await this.kit();
    await this.dispose();
    // the same two progress sources as local-agent's engine, whichever is further along; never backwards
    const files = new Map<string, { loaded: number; total: number }>();
    let shown = 0;
    const report = (p: number): void => {
      if (p <= shown) return;
      shown = Math.min(1, p);
      onProgress(shown);
    };
    const progress_callback = (info: unknown): void => {
      const i = info as { status?: string; file?: string; loaded?: number; total?: number };
      if (typeof i.loaded !== "number" || !i.total) return;
      if (i.status === "progress_total") report(i.loaded / i.total);
      else if (i.status === "progress" && i.file) {
        files.set(i.file, { loaded: i.loaded, total: i.total });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        report(loaded / Math.max(total, expectedBytes));
      }
    };
    this.#vad = await kit.loadVad({});
    const options: ModelLoadOptions = { device, dtype: spec.dtype, progress_callback };
    if (spec.runtime === "voxtral") this.#voxtral = await kit.loadVoxtral(spec.repo, options);
    else this.#asr = await kit.loadAsr(spec.repo, options);
    this.#spec = spec;
    report(1);
  }

  /** True when the model would load from the browser cache without a download. Never throws. */
  async isCached(spec: ModelSpec, device: Device): Promise<boolean> {
    try {
      return (await (await this.kit()).isCached?.(spec, device)) ?? false;
    } catch {
      return false;
    }
  }

  /** Start a dictation in `language` (BCP 47); `emit` gets its text. */
  start(language: string, emit: (event: DictationEvent) => void): Dictation {
    const spec = this.#spec;
    if (!spec || !this.#vad) throw new Error("The speech model isn't loaded: send init first.");
    if (spec.runtime === "voxtral") return this.#streaming(emit);
    return this.#phrases(language, spec, emit);
  }

  /** Whisper / Moonshine: the detector cuts phrases, each is transcribed when it ends. */
  #phrases(language: string, spec: ModelSpec, emit: (event: DictationEvent) => void): Dictation {
    const asr = this.#asr;
    if (!asr) throw new Error("The speech model isn't loaded: send init first.");
    const detector: VoiceDetector = createVoiceDetector({ model: this.#vad!, maxPhraseMs: MAX_PHRASE_MS });
    detector.reset();
    const options: Record<string, unknown> = spec.takesLanguage
      ? { language: language.split("-")[0]!.toLowerCase(), task: "transcribe", return_timestamps: false }
      : { return_timestamps: false };
    // detection and transcription in order: a phrase's text never overtakes the one before it
    let chain: Promise<void> = Promise.resolve();
    let failure: unknown;
    const transcribe = async (audio: Float32Array): Promise<void> => {
      const text = textOf(await asr(audio, options));
      if (text) emit({ type: "final", text });
    };
    const run = (work: () => Promise<void>): void => {
      chain = chain.then(work).catch((err) => {
        failure ??= err;
      });
    };
    return {
      push(samples) {
        run(async () => {
          for (const event of await detector.push(samples)) if (event.type === "speech-end") await transcribe(event.audio);
        });
      },
      async finish() {
        run(async () => {
          for (const event of detector.flush()) if (event.type === "speech-end") await transcribe(event.audio);
        });
        await chain;
        if (failure) throw failure;
      },
    };
  }

  /** Voxtral: text while the audio arrives, one phrase for the whole dictation (partial chunks, one final). */
  #streaming(emit: (event: DictationEvent) => void): Dictation {
    const stream = this.#voxtral;
    if (!stream) throw new Error("The speech model isn't loaded: send init first.");
    const audio = createAsyncQueue<Float32Array>();
    let text = "";
    const done = stream({
      audio,
      onText(delta) {
        text += delta;
        if (text.trim()) emit({ type: "partial", text: text.trim() });
      },
    });
    return {
      push: (samples) => audio.push(samples),
      async finish() {
        audio.end();
        await done;
        if (text.trim()) emit({ type: "final", text: text.trim() });
      },
    };
  }

  /** Free the model (GPU memory) and the detector. */
  async dispose(): Promise<void> {
    await this.#asr?.dispose?.();
    await this.#voxtral?.dispose?.();
    this.#vad?.dispose?.();
    this.#asr = this.#voxtral = this.#vad = null;
    this.#spec = null;
  }
}
