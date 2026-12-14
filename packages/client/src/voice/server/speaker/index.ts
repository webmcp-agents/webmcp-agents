/**
 * Hosted read-aloud (D30): `createServerSpeaker`, sentences to the app's speech endpoint. Also the sentence tools both
 * speakers (and the cascade) are built on: the splitter and the streaming contract.
 */
export { createServerSpeaker } from "./server-speaker";
export type { ServerSpeakerOptions } from "./server-speaker";
export { splitSentences } from "../../local/speaker/sentences";
export type { SentenceOptions } from "../../local/speaker/sentences";
export { speakSentences } from "../../local/speaker/stream";
export type { SentenceSynthesizer, SpeakSentencesOptions } from "../../local/speaker/stream";
