/**
 * @webmcp-agents/client/voice: speech for `@webmcp-agents/client/chat`, built on the chat's `Transcriber`, `Speaker` and
 * `VoiceEngine` contracts. Each engine's name says where it runs: `Browser` (the browser's own recognition), `Server`
 * (the app's agent server), and on the device in `./local`.
 *
 *   import { createCascadeVoice, createServerSpeaker, createServerTranscriber } from "@webmcp-agents/client/voice";
 *   <AgentChat transcriber={createServerTranscriber()} speaker={createServerSpeaker()} />
 *
 * This entry has no optional peer. Besides the engines it exports the building blocks a voice engine of your own
 * composes (Reference): the microphone, the voice detector, playback and sentence-by-sentence speech.
 */
// ---------- the engines (Main) ----------
export { createCascadeVoice } from "./cascade";
export type { CascadeVoice, CascadeVoiceOptions } from "./cascade";
export { createBrowserTranscriber } from "./browser";
export type { BrowserTranscriberOptions } from "./browser";
export { createServerTranscriber } from "./server/transcriber";
export type { ServerTranscriberOptions } from "./server/transcriber";
export { createServerSpeaker } from "./server/speaker";
export type { ServerSpeakerOptions } from "./server/speaker";
// ---------- building blocks for an engine of your own (Reference) ----------
export { createPlayback, openMicrophone } from "./audio";
export type { Microphone, MicrophoneErrorCode, OpenMicrophoneOptions, Playback, PlaybackChunk, PlaybackOptions } from "./audio";
export { createVoiceDetector } from "./vad";
export type { VoiceActivity, VoiceDetector, VoiceDetectorOptions } from "./vad";
export { speakSentences, splitSentences } from "./server/speaker";
export type { SentenceOptions, SentenceSynthesizer, SpeakSentencesOptions } from "./server/speaker";
