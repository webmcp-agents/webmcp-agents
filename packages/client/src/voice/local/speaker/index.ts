/**
 * On-device read-aloud (D32): `createLocalSpeaker`. Supertonic 3 speaks every language here, on onnxruntime-web in the
 * speaker's worker (`speaker.worker.ts`). The sentence splitter and the streaming contract it shares with the hosted
 * speaker are exported from the package's main entry.
 */
export { createLocalSpeaker } from "./local-speaker";
export type { LocalSpeaker, LocalSpeakerOptions } from "./local-speaker";
export type { LocalSpeechModelId, SupertonicLanguage, SupertonicVoice } from "./models";
