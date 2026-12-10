/**
 * Voice mode as a cascade (D33): the transcriber's phrase becomes the person's message through the chat's own run, and
 * the reply is spoken sentence by sentence as it streams, with barge-in and the confirm rule.
 */
export { CASCADE_DEFAULTS, createCascadeVoice } from "./cascade";
export type { CascadeVoice, CascadeVoiceOptions } from "./cascade";
