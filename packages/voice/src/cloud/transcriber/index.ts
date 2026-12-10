/** Hosted speech to text through the app's endpoint, phrase by phrase (D30). */
export { createCloudTranscriber, TRANSCRIPTION_LANGUAGE_HEADER } from "./transcriber";
export type { CloudTranscriberOptions } from "./transcriber";
export { encodeWav, WAV_HEADER_BYTES } from "./wav";
