/**
 * Supertonic 3 on onnxruntime-web (D32), ported from `tts-supertonic-demo` (`lib/tts/supertonic-runtime.ts`): text
 * normalised and mapped to ids through the model's Unicode table, then four models in turn (duration predictor, text
 * encoder, a few denoising steps of the vector estimator, vocoder), one voice style per voice, WebGPU first and WASM
 * when WebGPU cannot run it. Runs inside the speaker's worker; onnxruntime-web is handed in as a kit, so tests inject
 * fake sessions and nothing is downloaded.
 *
 * Changes from the demo: typed arrays instead of nested number arrays (a sentence is ~10⁵ samples), the language
 * checked before any work, the waveform trimmed to the predicted duration, an abort checked between model runs, and
 * progress across all four files by their known sizes.
 */
import { abortError, SPEECH_LANGUAGE, voiceError } from "./codes";
import type { AssetStore } from "./assets";
import {
  primaryLanguage,
  SUPERTONIC_FILES,
  SUPERTONIC_LANGUAGES,
  SUPERTONIC_VOICES,
  type SupertonicLanguage,
  type SupertonicVoice,
  voiceStylePath,
} from "./models";

// ---------- the kit: what the engine needs of onnxruntime-web ----------

/** A tensor as the engine reads it back: its data and its shape. */
export interface SupertonicTensor {
  readonly data: unknown;
  readonly dims: readonly number[];
}

/** One ONNX inference session. */
export interface SupertonicSession {
  run(feeds: Record<string, SupertonicTensor>): Promise<Record<string, SupertonicTensor>>;
  release?(): Promise<void> | void;
}

/** Where the models run: the GPU through WebGPU, or the CPU through WebAssembly. */
export type SupertonicDevice = "webgpu" | "wasm";

/** What the engine needs of onnxruntime-web. Tests pass fake sessions; the worker passes {@link onnxRuntimeKit}. */
export interface SupertonicKit {
  /** An inference session for one model's bytes on `device`. Rejects when the device cannot run it. */
  createSession(model: Uint8Array, device: SupertonicDevice): Promise<SupertonicSession>;
  /** A tensor. */
  tensor(type: "float32" | "int64", data: Float32Array | BigInt64Array, dims: readonly number[]): SupertonicTensor;
  /** Whether WebGPU is there to try first. Default: `navigator.gpu` exists. */
  hasWebGpu?(): boolean;
}

/** The parts of the `onnxruntime-web` module {@link onnxRuntimeKit} uses (typed here so the module stays optional). */
export interface OnnxRuntimeLike {
  InferenceSession: {
    create(model: Uint8Array, options: { executionProviders: string[]; graphOptimizationLevel: "all" }): Promise<SupertonicSession>;
  };
  Tensor: new (type: "float32" | "int64", data: Float32Array | BigInt64Array, dims: readonly number[]) => SupertonicTensor;
}

/**
 * The kit over onnxruntime-web, as the speaker's worker builds it (`onnxRuntimeKit(await import("onnxruntime-web"))`).
 * Sessions use one execution provider each, so a failed WebGPU session is reported, not silently run on the CPU.
 */
export function onnxRuntimeKit(ort: OnnxRuntimeLike): SupertonicKit {
  return {
    createSession: (model, device) => ort.InferenceSession.create(model, { executionProviders: [device], graphOptimizationLevel: "all" }),
    tensor: (type, data, dims) => new ort.Tensor(type, data, dims),
    hasWebGpu: () => Boolean((globalThis.navigator as (Navigator & { gpu?: unknown }) | undefined)?.gpu),
  };
}

// ---------- configuration and inputs ----------

/** `onnx/tts.json`: what the latent's shape is made of. */
interface SupertonicConfig {
  ae: { sample_rate: number; base_chunk_size: number };
  ttl: { chunk_compress_factor: number; latent_dim: number };
}

/** `voice_styles/<voice>.json`: the two style tensors of a voice. */
interface VoiceStyleJson {
  style_ttl: { dims: number[]; data: unknown[] };
  style_dp: { dims: number[]; data: unknown[] };
}

/** A voice's style, as tensors. */
interface VoiceStyle {
  ttl: SupertonicTensor;
  dp: SupertonicTensor;
}

/** Nested arrays of numbers, flattened in order. */
function flatten(value: unknown[]): Float32Array {
  const out: number[] = [];
  const stack: unknown[] = [value];
  while (stack.length) {
    const current = stack.pop();
    if (Array.isArray(current)) for (let i = current.length - 1; i >= 0; i--) stack.push(current[i]);
    else out.push(Number(current ?? 0));
  }
  return new Float32Array(out);
}

const EMOJI =
  /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
const REPLACEMENTS: [string, string][] = [
  ["–", "-"],
  ["‑", "-"],
  ["—", "-"],
  ["_", " "],
  ["“", '"'],
  ["”", '"'],
  ["‘", "'"],
  ["’", "'"],
  ["´", "'"],
  ["`", "'"],
  ["[", " "],
  ["]", " "],
  ["|", " "],
  ["/", " "],
  ["#", " "],
  ["→", " "],
  ["←", " "],
  ["@", " at "],
  ["e.g.,", "for example, "],
  ["i.e.,", "that is, "],
];

/**
 * The text as the model was trained on it (the demo's `preprocessText`): NFKD, no emoji, typographic quotes and dashes
 * made plain, a final punctuation mark, wrapped in the language's tags (`<en>…</en>`).
 */
export function normalizeForSupertonic(text: string, language: SupertonicLanguage): string {
  let s = text.normalize("NFKD").replace(EMOJI, "");
  for (const [from, to] of REPLACEMENTS) s = s.replaceAll(from, to);
  s = s
    .replace(/[♥☆♡©\\]/g, "")
    .replace(/ ([,.!?;:'])/g, "$1")
    .replace(/"{2,}/g, '"')
    .replace(/'{2,}/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[.!?;:,'")\]}…。」』】〉》›»؟]$/.test(s)) s += ".";
  return `<${language}>${s}</${language}>`;
}

/**
 * Pieces of at most `max` characters (300; 120 for Korean and Japanese, as the demo does), cut at sentence ends and
 * then at spaces. The speaker already hands one sentence at a time; this covers a sentence longer than the limit.
 */
export function chunkForSupertonic(text: string, language: SupertonicLanguage): string[] {
  const max = language === "ko" || language === "ja" ? 120 : 300;
  const chunks: string[] = [];
  for (const paragraph of text.trim().split(/\n\s*\n+/)) {
    let current = "";
    const push = (piece: string) => {
      if (current && current.length + piece.length + 1 > max) {
        chunks.push(current.trim());
        current = "";
      }
      current += `${current ? " " : ""}${piece}`;
    };
    for (const sentence of paragraph.trim().split(/(?<=[.!?。！？؟])\s+/)) {
      if (sentence.length <= max) {
        push(sentence);
        continue;
      }
      for (const word of sentence.split(/\s+/)) {
        if (word.length > max) for (let i = 0; i < word.length; i += max) push(word.slice(i, i + max));
        else push(word);
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }
  return chunks.filter(Boolean);
}

// ---------- the engine ----------

/** Options for {@link SupertonicEngine.load}. */
export interface SupertonicLoadOptions {
  /** `"auto"` (default): WebGPU when there is a GPU, falling back to WASM when a WebGPU session cannot be created. */
  device?: SupertonicDevice | "auto";
  /** 0–1 across every file of the model. */
  onProgress?: (progress: number) => void;
  /** Aborting it stops the download; the engine stays unloaded. */
  signal?: AbortSignal;
}

/** Options for {@link SupertonicEngine.synthesize}. */
export interface SupertonicSynthesizeOptions {
  /** One of the ten voices. Default `"F2"`. */
  voice?: SupertonicVoice;
  /** Denoising steps: more is cleaner and slower. Default 5. */
  steps?: number;
  /** Speaking rate. Default 1.05 (the demo's). */
  speed?: number;
  /** Silence after the sentence, in seconds, so sentences played back to back breathe. Default 0.2. */
  pause?: number;
  /** Aborting it stops between model runs (the run in progress finishes first). */
  signal?: AbortSignal;
  /** Noise source for the latent, 0–1. Default `Math.random` (tests make it repeatable). */
  random?: () => number;
}

/** What {@link SupertonicEngine.synthesize} returns: mono samples and their rate. */
export interface SupertonicAudio {
  samples: Float32Array;
  sampleRate: number;
}

const MODEL_FILES = ["onnx/duration_predictor.onnx", "onnx/text_encoder.onnx", "onnx/vector_estimator.onnx", "onnx/vocoder.onnx"] as const;
const TOTAL_BYTES = Object.values(SUPERTONIC_FILES).reduce((sum, n) => sum + n, 0);
const CHUNK_SILENCE_S = 0.3;

/** The Supertonic 3 pipeline: `load` once, then `synthesize` sentence by sentence. Not safe for overlapping calls. */
export class SupertonicEngine {
  private config: SupertonicConfig | undefined;
  private indexer: number[] | undefined;
  private sessions: { dp: SupertonicSession; enc: SupertonicSession; est: SupertonicSession; voc: SupertonicSession } | undefined;
  private readonly styles = new Map<SupertonicVoice, VoiceStyle>();
  /** The device the sessions run on, once loaded. */
  device: SupertonicDevice | undefined;

  constructor(
    private readonly kit: SupertonicKit,
    private readonly assets: AssetStore,
  ) {}

  /** Whether `load` has finished. */
  get loaded(): boolean {
    return this.sessions !== undefined;
  }

  /** The output sample rate, from the model's `tts.json`, once loaded (0 before). */
  get sampleRate(): number {
    return this.config?.ae.sample_rate ?? 0;
  }

  /** Download (or read from the cache) the configuration, the character table and the four models, and open them. */
  async load(options: SupertonicLoadOptions = {}): Promise<void> {
    if (this.sessions) return;
    const { signal, onProgress } = options;
    const loadedBytes = new Map<string, number>();
    const report = (path: string) => (n: number) => {
      loadedBytes.set(path, n);
      let sum = 0;
      for (const v of loadedBytes.values()) sum += v;
      onProgress?.(Math.min(1, sum / TOTAL_BYTES));
    };

    // ---------- 1. the files (in parallel, as the demo does) ----------
    const [configBytes, indexerBytes, ...models] = await Promise.all([
      this.assets.bytes("onnx/tts.json", report("onnx/tts.json"), signal),
      this.assets.bytes("onnx/unicode_indexer.json", report("onnx/unicode_indexer.json"), signal),
      ...MODEL_FILES.map((path) => this.assets.bytes(path, report(path), signal)),
    ]);
    if (signal?.aborted) throw abortError(signal);
    const decode = (buffer: ArrayBuffer) => JSON.parse(new TextDecoder().decode(buffer));
    const config = decode(configBytes!) as SupertonicConfig;
    const indexer = decode(indexerBytes!) as number[];

    // ---------- 2. sessions: WebGPU, then WASM ----------
    const device = options.device ?? "auto";
    const gpu = this.kit.hasWebGpu ? this.kit.hasWebGpu() : Boolean((globalThis.navigator as { gpu?: unknown } | undefined)?.gpu);
    const devices: SupertonicDevice[] = device === "auto" ? (gpu ? ["webgpu", "wasm"] : ["wasm"]) : [device];
    let lastError: unknown;
    for (const candidate of devices) {
      if (signal?.aborted) throw abortError(signal);
      const opened: SupertonicSession[] = [];
      try {
        for (const bytes of models) opened.push(await this.kit.createSession(new Uint8Array(bytes as ArrayBuffer), candidate));
        const [dp, enc, est, voc] = opened as [SupertonicSession, SupertonicSession, SupertonicSession, SupertonicSession];
        this.sessions = { dp, enc, est, voc };
        this.config = config;
        this.indexer = indexer;
        this.device = candidate;
        onProgress?.(1);
        return;
      } catch (err) {
        lastError = err;
        await Promise.all(opened.map(async (s) => s.release?.())).catch(() => {});
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`Supertonic 3 could not start: ${String(lastError)}`);
  }

  /** Read a voice's style (once per voice). */
  async loadVoice(voice: SupertonicVoice, signal?: AbortSignal): Promise<void> {
    if (this.styles.has(voice)) return;
    if (!SUPERTONIC_VOICES.includes(voice))
      throw new Error(`Unknown Supertonic 3 voice "${voice}". Voices: ${SUPERTONIC_VOICES.join(", ")}.`);
    const json = await this.assets.json<VoiceStyleJson>(voiceStylePath(voice), signal);
    this.styles.set(voice, {
      ttl: this.kit.tensor("float32", flatten(json.style_ttl.data), json.style_ttl.dims),
      dp: this.kit.tensor("float32", flatten(json.style_dp.data), json.style_dp.dims),
    });
  }

  /**
   * Speech for `text` in `language`. Throws a `VoiceError` with `code` `speech_language` for a language Supertonic 3
   * does not speak, before any model runs.
   */
  async synthesize(text: string, language: string, options: SupertonicSynthesizeOptions = {}): Promise<SupertonicAudio> {
    const lang = primaryLanguage(language);
    if (!(SUPERTONIC_LANGUAGES as readonly string[]).includes(lang)) {
      throw voiceError(`Supertonic 3 does not speak "${language}".`, SPEECH_LANGUAGE);
    }
    if (!this.sessions || !this.config) throw new Error("Supertonic 3 is not loaded: call load() first.");
    const voice = options.voice ?? "F2";
    await this.loadVoice(voice, options.signal);
    const style = this.styles.get(voice)!;
    const rate = this.config.ae.sample_rate;

    const pieces: Float32Array[] = [];
    for (const chunk of chunkForSupertonic(text, lang as SupertonicLanguage)) {
      if (pieces.length) pieces.push(new Float32Array(Math.floor(CHUNK_SILENCE_S * rate)));
      pieces.push(await this.infer(chunk, lang as SupertonicLanguage, style, options));
    }
    const pause = Math.max(0, options.pause ?? 0.2);
    if (pieces.length && pause) pieces.push(new Float32Array(Math.floor(pause * rate)));
    const length = pieces.reduce((sum, p) => sum + p.length, 0);
    const samples = new Float32Array(length);
    let at = 0;
    for (const piece of pieces) {
      samples.set(piece, at);
      at += piece.length;
    }
    return { samples, sampleRate: rate };
  }

  /** Release the sessions. The engine can `load` again after. */
  async dispose(): Promise<void> {
    const sessions = this.sessions;
    this.sessions = undefined;
    this.styles.clear();
    if (sessions) await Promise.all(Object.values(sessions).map(async (s) => s.release?.())).catch(() => {});
  }

  /** One chunk through the four models. */
  private async infer(
    text: string,
    lang: SupertonicLanguage,
    style: VoiceStyle,
    options: SupertonicSynthesizeOptions,
  ): Promise<Float32Array> {
    const { signal } = options;
    const check = () => {
      if (signal?.aborted) throw abortError(signal);
    };
    const { dp, enc, est, voc } = this.sessions!;
    const config = this.config!;
    const rate = config.ae.sample_rate;
    const random = options.random ?? Math.random;
    const steps = Math.max(1, Math.round(options.steps ?? 5));
    const speed = Number.isFinite(options.speed) && options.speed! > 0 ? options.speed! : 1.05;

    // ---------- 1. text to ids (code points through the model's table; unknown → -1) ----------
    const chars = Array.from(normalizeForSupertonic(text, lang));
    const ids = new BigInt64Array(chars.length);
    chars.forEach((c, i) => {
      const cp = c.codePointAt(0) ?? 0;
      ids[i] = BigInt(cp < this.indexer!.length ? (this.indexer![cp] ?? -1) : -1);
    });
    const textIds = this.kit.tensor("int64", ids, [1, chars.length]);
    const textMask = this.kit.tensor("float32", new Float32Array(chars.length).fill(1), [1, 1, chars.length]);

    // ---------- 2. duration, then the text embedding ----------
    check();
    const durationOut = await dp.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
    const raw = Number((durationOut.duration!.data as ArrayLike<number>)[0]);
    const scaled = raw / speed;
    const duration = Number.isFinite(scaled) && scaled > 1 / rate ? scaled : 0.12;
    check();
    const textEmb = (await enc.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask })).text_emb!;

    // ---------- 3. the noisy latent, masked to the duration ----------
    const chunkSize = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
    const dims = config.ttl.latent_dim * config.ttl.chunk_compress_factor;
    if (!(chunkSize > 0) || !(dims > 0)) throw new Error("Supertonic 3's configuration has no latent shape.");
    const waveLength = Math.floor(duration * rate);
    const frames = Math.max(1, Math.floor((waveLength + chunkSize - 1) / chunkSize));
    let latent = new Float32Array(dims * frames);
    for (let i = 0; i < latent.length; i++) {
      // Box–Muller, as the demo samples it
      const u1 = Math.max(0.0001, random());
      const u2 = random();
      latent[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }
    const latentMask = this.kit.tensor("float32", new Float32Array(frames).fill(1), [1, 1, frames]);
    const total = this.kit.tensor("float32", new Float32Array([steps]), [1]);

    // ---------- 4. denoising steps ----------
    for (let step = 0; step < steps; step++) {
      check();
      const out = await est.run({
        noisy_latent: this.kit.tensor("float32", latent, [1, dims, frames]),
        text_emb: textEmb,
        style_ttl: style.ttl,
        latent_mask: latentMask,
        text_mask: textMask,
        current_step: this.kit.tensor("float32", new Float32Array([step]), [1]),
        total_step: total,
      });
      latent = Float32Array.from(out.denoised_latent!.data as ArrayLike<number>);
    }

    // ---------- 5. the vocoder, trimmed to the predicted duration ----------
    check();
    const wav = (await voc.run({ latent: this.kit.tensor("float32", latent, [1, dims, frames]) })).wav_tts!;
    const samples = Float32Array.from(wav.data as ArrayLike<number>);
    return waveLength > 0 && waveLength < samples.length ? samples.slice(0, waveLength) : samples;
  }
}
