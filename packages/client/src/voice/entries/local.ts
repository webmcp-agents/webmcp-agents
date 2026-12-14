/**
 * @webmcp-agents/client/voice/local: on-device speech. The models run in Web Workers (transformers.js, onnxruntime-web, both
 * optional peers loaded only there) and download only after the person agrees.
 */
export { createLocalTranscriber } from "../local/transcriber";
export type { LocalTranscriberModel, LocalTranscriberOptions } from "../local/transcriber";
export { createLocalSpeaker } from "../local/speaker";
export type { LocalSpeaker, LocalSpeakerOptions, LocalSpeechModelId, SupertonicLanguage, SupertonicVoice } from "../local/speaker";
