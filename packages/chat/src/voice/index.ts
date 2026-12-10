/**
 * The chat's voice layer: generic helpers for any `VoiceResource` (status, models, language, the consent and download
 * flow, the level meter, error codes) and dictation into the message box. Read-aloud and voice mode build on the
 * generic half.
 */
export { useVoicePrepare } from "./consent";
export type { VoiceDownloadStatus, VoicePrepare, VoiceReadiness } from "./consent";
export { createDictationDraft } from "./draft";
export type { DictationDraft, DraftState } from "./draft";
export { voiceErrorCode } from "./errors";
export { languageName, primaryLanguage, supportsLanguage } from "./language";
export { LEVEL_PROPERTY, prefersReducedMotion, useLevelMeter } from "./level";
export { READY, selectedModel, useVoiceLanguage, useVoiceModels, useVoiceStatus } from "./resource";
export { canReadAloud, spokenText, useReadAloud } from "./read-aloud";
export type { ReadAloudAnnouncement, ReadAloudControls, ReadAloudState, UseReadAloudOptions } from "./read-aloud";
export { useDictation } from "./use-dictation";
export type { DictationAnnouncement, DictationControls, DictationState, UseDictationOptions } from "./use-dictation";
