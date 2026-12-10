/**
 * Voice-activity detection (D29): Silero VAD through transformers.js (injected, so nothing here imports it), an energy
 * fallback with no download, and the detector that turns frame scores into phrases.
 */
export { createVoiceDetector, detectPhrases } from "./detector";
export type { VoiceActivity, VoiceDetector, VoiceDetectorOptions } from "./detector";
export { createEnergyVad } from "./energy";
export type { EnergyVadOptions } from "./energy";
export type { VadModel } from "./model";
export { loadSileroVad, SILERO_VAD_REPO, transformersSileroKit } from "./silero";
export type { LoadSileroOptions, SileroKit, SileroSession, SileroTensor, TransformersForSilero } from "./silero";
