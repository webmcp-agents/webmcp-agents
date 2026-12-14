/**
 * The on-device speech models and which language each speaks (D32). One model today: Supertonic 3, for every language
 * it was trained on. Kokoro was dropped by the spike (`notes/kokoro-spike.md`): its browser phonemizer is GPL-3.0
 * eSpeak NG and speaks English only. A later model is one more entry here and one more engine, with no API change.
 */
import type { ModelChoice } from "@webmcp-agents/core/internal";

/** The Hugging Face repository Supertonic 3's weights and voice styles are fetched from, by the person's browser. */
export const SUPERTONIC_REPO = "Supertone/supertonic-3";

/** The base URL the files below are read from. */
export const SUPERTONIC_BASE_URL = `https://huggingface.co/${SUPERTONIC_REPO}/resolve/main`;

/** Supertonic 3's ten voices: five female, five male. Any voice speaks any of its languages. */
export const SUPERTONIC_VOICES = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"] as const;

/** One of Supertonic 3's voices. */
export type SupertonicVoice = (typeof SUPERTONIC_VOICES)[number];

/** The voice used when the app names none: warm and clear in every language. */
export const DEFAULT_SUPERTONIC_VOICE: SupertonicVoice = "F2";

/**
 * The 31 languages Supertonic 3 speaks (its model card), as BCP 47 primary subtags. Arabic, English and Spanish are
 * among them.
 */
export const SUPERTONIC_LANGUAGES = [
  "ar",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "et",
  "fi",
  "fr",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "nl",
  "pl",
  "pt",
  "ro",
  "ru",
  "sk",
  "sl",
  "sv",
  "tr",
  "uk",
  "vi",
] as const;

/** A language Supertonic 3 speaks. */
export type SupertonicLanguage = (typeof SUPERTONIC_LANGUAGES)[number];

/**
 * Supertonic 3's files and their sizes in bytes (read from the repository, 2026-12): the four ONNX models of its
 * pipeline (duration predictor, text encoder, vector estimator, vocoder), its configuration and its character table.
 * The sizes make download progress exact across the files.
 */
export const SUPERTONIC_FILES = {
  "onnx/tts.json": 8_253,
  "onnx/unicode_indexer.json": 277_676,
  "onnx/duration_predictor.onnx": 3_700_147,
  "onnx/text_encoder.onnx": 36_416_150,
  "onnx/vector_estimator.onnx": 256_534_781,
  "onnx/vocoder.onnx": 101_424_195,
} as const;

/** One voice style file (`voice_styles/<voice>.json`), about 0.29 MB. */
export const SUPERTONIC_VOICE_BYTES = 292_000;

/** The path of a voice's style file in the repository. */
export const voiceStylePath = (voice: SupertonicVoice): string => `voice_styles/${voice}.json`;

/** Every file Supertonic 3 and one of its voices need: what a cache check looks for. */
export const supertonicFiles = (voice: SupertonicVoice): string[] => [...Object.keys(SUPERTONIC_FILES), voiceStylePath(voice)];

/** The ids `createLocalSpeaker({ model })` takes. */
export type LocalSpeechModelId = "supertonic-3";

/** What an on-device speech model is, for the chat's download card and picker. */
export interface LocalSpeechModelInfo {
  /** Short name, e.g. "Supertonic 3". */
  label: string;
  /** One sentence on what it is. */
  brief: string;
  /** Download size in bytes for the model and one voice. */
  bytes: number;
  /** The languages it speaks. */
  languages: readonly string[];
  /** Its voices. */
  voices: readonly string[];
  /** The voice used when the app names none. */
  defaultVoice: string;
  /** The license the weights come under: a deploying site must honour its terms (see the read-aloud page). */
  license: string;
}

/** The on-device speech models, by id. */
export const LOCAL_SPEECH_MODELS: Record<LocalSpeechModelId, LocalSpeechModelInfo> = {
  "supertonic-3": {
    label: "Supertonic 3",
    brief: "One voice model for 31 languages, Arabic, English and Spanish among them. Runs on WebGPU or the CPU.",
    bytes: Object.values(SUPERTONIC_FILES).reduce((sum, n) => sum + n, 0) + SUPERTONIC_VOICE_BYTES,
    languages: SUPERTONIC_LANGUAGES,
    voices: SUPERTONIC_VOICES,
    defaultVoice: DEFAULT_SUPERTONIC_VOICE,
    license: "OpenRAIL-M",
  },
};

/** The primary subtag of a BCP 47 tag, in lower case: `"es-MX"` → `"es"`. */
export const primaryLanguage = (tag: string): string => tag.trim().split(/[-_]/)[0]!.toLowerCase();

/**
 * The on-device model that speaks `language` (`"auto"`'s rule, R-TTS-5), or `undefined` when none does. Matched on the
 * primary subtag, so `"es-MX"` is Spanish.
 *
 * @example
 * localSpeechModelFor("ar"); // "supertonic-3"
 * localSpeechModelFor("sw"); // undefined: no on-device voice speaks Swahili
 */
export function localSpeechModelFor(language: string): LocalSpeechModelId | undefined {
  const primary = primaryLanguage(language);
  for (const [id, info] of Object.entries(LOCAL_SPEECH_MODELS) as [LocalSpeechModelId, LocalSpeechModelInfo][]) {
    if (info.languages.includes(primary)) return id;
  }
  return undefined;
}

/** The model as a `ModelChoice` for the chat. */
export function speechModelChoice(id: LocalSpeechModelId, state: { cached?: boolean; selected?: boolean }): ModelChoice {
  const info = LOCAL_SPEECH_MODELS[id];
  return {
    id,
    label: info.label,
    brief: info.brief,
    bytes: info.bytes,
    recommended: true,
    ...(state.cached !== undefined && { cached: state.cached }),
    ...(state.selected !== undefined && { selected: state.selected }),
  };
}
