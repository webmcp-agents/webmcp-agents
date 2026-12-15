/**
 * The on-device speech-to-text models (D29), by name. Sizes are the download at the dtype used (verified on the
 * onnx-community model cards, 2026-12), Silero VAD's 2 MB not included.
 */

/** How a model runs: transformers.js' speech-recognition pipeline, or Voxtral's own model and processor classes. */
export type TranscriberRuntime = "asr-pipeline" | "voxtral";

/** One on-device transcription model. */
export interface LocalTranscriberModelInfo {
  /** The Hugging Face repo transformers.js loads. */
  repo: string;
  /** Short name for the picker and the download card, e.g. "Whisper base". */
  label: string;
  /** One sentence on when to pick it. */
  brief: string;
  /** The download, in bytes, at `dtype`. */
  bytes: number;
  /** The weights' precision. */
  dtype: "q8" | "q4f16";
  /** The languages it recognises (BCP 47 primary subtags). */
  languages: readonly string[];
  runtime: TranscriberRuntime;
  /** Runs only on WebGPU: no WASM fallback (Voxtral, R-STT-9). */
  webgpuOnly?: boolean;
  /** Whisper takes a `language` and `task`; Moonshine recognises its one language without being told. */
  takesLanguage: boolean;
  /** The weights' license, as its reference page names it. */
  license: string;
  /**
   * Never a default and never chosen automatically: used only when the app names it (R-STT-9). Moonshine Arabic's
   * license limits commercial use.
   */
  byNameOnly?: boolean;
}

/** The 13 languages Voxtral Realtime transcribes (its model card). */
const VOXTRAL_LANGUAGES = ["en", "ar", "es", "fr", "pt", "hi", "de", "nl", "it", "zh", "ja", "ko", "ru"] as const;

/** The named on-device models. Any other id is refused: each needs a size, its languages and a runtime. */
export const LOCAL_TRANSCRIBER_MODELS = {
  "whisper-base": {
    repo: "onnx-community/whisper-base",
    label: "Whisper base",
    brief: "English, Arabic and Spanish in one small model. The default.",
    bytes: 77_000_000,
    dtype: "q8",
    languages: ["en", "ar", "es"],
    runtime: "asr-pipeline",
    takesLanguage: true,
    license: "MIT",
  },
  "whisper-small": {
    repo: "onnx-community/whisper-small",
    label: "Whisper small",
    brief: "More accurate than base, three times the download.",
    bytes: 249_000_000,
    dtype: "q8",
    languages: ["en", "ar", "es"],
    runtime: "asr-pipeline",
    takesLanguage: true,
    license: "MIT",
  },
  "moonshine-base": {
    repo: "onnx-community/moonshine-base-ONNX",
    label: "Moonshine base",
    brief: "English only, faster than Whisper on long phrases.",
    bytes: 63_000_000,
    dtype: "q8",
    languages: ["en"],
    runtime: "asr-pipeline",
    takesLanguage: false,
    license: "MIT",
  },
  "moonshine-tiny-ar": {
    repo: "onnx-community/moonshine-tiny-ar-ONNX",
    label: "Moonshine tiny (Arabic)",
    brief: "Arabic only, the smallest download. Its license limits commercial use.",
    bytes: 28_000_000,
    dtype: "q8",
    languages: ["ar"],
    runtime: "asr-pipeline",
    takesLanguage: false,
    license: "Moonshine AI Community License",
    byNameOnly: true,
  },
  "voxtral-realtime": {
    repo: "onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX",
    label: "Voxtral Realtime",
    brief: "Text as you speak, in 13 languages. A 2.8 GB download; needs WebGPU.",
    bytes: 2_840_000_000,
    dtype: "q4f16",
    languages: VOXTRAL_LANGUAGES,
    runtime: "voxtral",
    webgpuOnly: true,
    takesLanguage: false,
    license: "Apache-2.0",
  },
} as const satisfies Record<string, LocalTranscriberModelInfo>;

/** A named on-device transcription model. */
export type LocalTranscriberModel = keyof typeof LOCAL_TRANSCRIBER_MODELS;

/** The default: Whisper base, for English, Arabic and Spanish (R-STT-9). Never `moonshine-tiny-ar`. */
export const DEFAULT_TRANSCRIBER_MODEL: LocalTranscriberModel = "whisper-base";

/** The table entry for `name`, or undefined for a name the table does not have. */
export const transcriberModel = (name: string): LocalTranscriberModelInfo | undefined =>
  Object.hasOwn(LOCAL_TRANSCRIBER_MODELS, name) ? (LOCAL_TRANSCRIBER_MODELS as Record<string, LocalTranscriberModelInfo>)[name] : undefined;
