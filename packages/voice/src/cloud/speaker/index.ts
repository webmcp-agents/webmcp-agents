/**
 * Hosted read-aloud (D30): `createCloudSpeaker`, sentences to the app's speech endpoint. Also the sentence tools both
 * speakers (and the cascade) are built on: the splitter and the streaming contract.
 */
export { createCloudSpeaker } from "./cloud-speaker";
export type { CloudSpeakerOptions } from "./cloud-speaker";
export { decodeWav } from "./decode";
export type { AudioDecoder } from "./decode";
export { createSentenceSplitter, SENTENCE_MAX_CHARS, sentencesOf, speakableText, splitSentences } from "../../local/speaker/sentences";
export type { SentenceOptions, SentenceSplitter } from "../../local/speaker/sentences";
export { speakSentences } from "../../local/speaker/stream";
export type { SentenceSynthesizer, SpeakSentencesOptions } from "../../local/speaker/stream";
