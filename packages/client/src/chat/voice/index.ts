/**
 * The chat's voice layer: generic helpers for any `VoiceResource` (status, models, language, the consent and download
 * flow, the level meter, error codes) and dictation into the message box. Read-aloud and voice mode build on the
 * generic half.
 */
export type { VoiceDownloadStatus, VoicePrepare, VoiceReadiness } from "./consent";
export type { DictationDraft, DraftState } from "./draft";
export { prefersReducedMotion } from "./level";
export { selectedModel } from "./resource";
export { useReadAloud } from "./read-aloud";
export type { ReadAloudAnnouncement, ReadAloudControls, ReadAloudState, UseReadAloudOptions } from "./read-aloud";
export { useDictation } from "./use-dictation";
export type { DictationAnnouncement, DictationControls, DictationState, UseDictationOptions } from "./use-dictation";
