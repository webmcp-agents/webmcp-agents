/**
 * @webmcp-agents/voice: speech for `@webmcp-agents/chat`, built on the chat's `Transcriber`, `Speaker` and
 * `VoiceEngine` contracts.
 *
 *   import { createCloudTranscriber, createCloudSpeaker, createCascadeVoice } from "@webmcp-agents/voice";
 *   <AgentChat transcriber={createCloudTranscriber()} speaker={createCloudSpeaker()} />
 *
 * This entry has no optional peer: the browser's recognition, the app's speech endpoints, the cascade, and the shared
 * audio and voice-detection modules. On-device models are in `./local`, hosted realtime sessions in `./realtime`,
 * ElevenLabs Agents in `./elevenlabs`. Each folder is one feature with its own index; this file only re-exports them.
 */
export * from "./audio";
export * from "./browser";
export * from "./cascade";
export * from "./cloud/speaker";
export * from "./cloud/transcriber";
export * from "./vad";
