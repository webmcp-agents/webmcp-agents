import type { VadModel } from "./model";

/** The Silero VAD weights on the Hugging Face Hub (ONNX, about 2 MB), run through transformers.js (D29). */
export const SILERO_VAD_REPO = "onnx-community/silero-vad";

/** Silero's frame at 16 kHz: 512 samples (32 ms). */
const SILERO_FRAME = 512;
/** Its recurrent state: [2, 1, 128] floats, threaded from one frame to the next. */
const STATE_DIMS = [2, 1, 128];

/** A tensor as the kit makes it; opaque to the VAD (it only hands tensors back to the model). */
export type SileroTensor = unknown;

/** The loaded Silero model: one call per frame, returning the speech probability and the next state. */
export type SileroSession = (inputs: {
  input: SileroTensor;
  sr: SileroTensor;
  state: SileroTensor;
}) => Promise<{ output: { data: ArrayLike<number | bigint> }; stateN: SileroTensor }>;

/**
 * What the Silero runner needs from transformers.js, injected so tests run it with a fake and nothing here imports the
 * library (an optional peer, loaded only inside the worker that runs the model). `transformersSileroKit` builds it from
 * the loaded module.
 */
export interface SileroKit {
  /** Load the model (`AutoModel.from_pretrained(repo, options)`), reporting download progress 0–1 when it can. */
  loadModel(repo: string, options: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<SileroSession>;
  /** Make a tensor (`new Tensor(type, data, dims)`). */
  tensor(type: "float32" | "int64", data: Float32Array | BigInt64Array, dims: readonly number[]): SileroTensor;
}

/** The parts of `@huggingface/transformers` the kit uses, typed loosely so no type of the optional peer is named. */
export interface TransformersForSilero {
  AutoModel: {
    from_pretrained(repo: string, options: Record<string, unknown>): Promise<unknown>;
  };
  Tensor: new (type: string, data: unknown, dims: number[]) => unknown;
}

/**
 * The Silero kit over a loaded transformers.js module: `AutoModel` with `model_type: "custom"` at fp32 (the VAD's ONNX
 * graph has no transformers config), and its `Tensor`.
 *
 * @example
 * // inside a worker
 * const kit = transformersSileroKit(await import("@huggingface/transformers"));
 * const vad = await loadSileroVad(kit);
 */
export function transformersSileroKit(transformers: TransformersForSilero): SileroKit {
  return {
    async loadModel(repo, { onProgress }) {
      const model = await transformers.AutoModel.from_pretrained(repo, {
        config: { model_type: "custom" },
        dtype: "fp32",
        progress_callback: (event: { status?: string; progress?: number }) => {
          if (event.status === "progress" && typeof event.progress === "number") onProgress?.(event.progress / 100);
        },
      });
      return model as SileroSession;
    },
    tensor: (type, data, dims) => new transformers.Tensor(type, data, [...dims]),
  };
}

/** Options for {@link loadSileroVad}. */
export interface LoadSileroOptions {
  /** The weights' repo. Default `onnx-community/silero-vad`. */
  repo?: string;
  /** Aborts the load. */
  signal?: AbortSignal;
  /** Download progress, 0–1. */
  onProgress?: (progress: number) => void;
}

/**
 * Loads Silero VAD through `kit` and wraps it as a `VadModel`: 512-sample frames at 16 kHz, the recurrent state
 * threaded from frame to frame, `reset()` back to zeros.
 */
export async function loadSileroVad(kit: SileroKit, options: LoadSileroOptions = {}): Promise<VadModel> {
  const session = await kit.loadModel(options.repo ?? SILERO_VAD_REPO, { signal: options.signal, onProgress: options.onProgress });
  const sr = kit.tensor("int64", BigInt64Array.from([16000n]), []);
  const zeros = () => kit.tensor("float32", new Float32Array(2 * 128), STATE_DIMS);
  let state = zeros();
  // frames are scored one at a time, in order: the state of frame n is the input of frame n + 1
  let chain: Promise<unknown> = Promise.resolve();
  return {
    frameSize: SILERO_FRAME,
    score(frame) {
      if (frame.length !== SILERO_FRAME) throw new RangeError(`Silero scores ${SILERO_FRAME}-sample frames, got ${frame.length}.`);
      const run = chain.then(async () => {
        const { output, stateN } = await session({ input: kit.tensor("float32", frame, [1, SILERO_FRAME]), sr, state });
        state = stateN;
        return Number(output.data[0] ?? 0);
      });
      chain = run.catch(() => {});
      return run;
    },
    reset() {
      state = zeros();
    },
  };
}
