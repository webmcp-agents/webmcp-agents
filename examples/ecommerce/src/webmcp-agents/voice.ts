/**
 * Field Store's voice pieces, made once per page, all hosted: dictation posts each phrase to /api/transcribe,
 * read-aloud asks /api/speech for a reply's audio, and voice mode is a realtime session that /api/realtime mints.
 * None holds a key: the endpoints (the Vite dev plugin, api/*.ts on Vercel) read theirs from the server env.
 * Nothing here touches the microphone or the speakers until the person presses a voice button in the chat.
 */
import { openai } from "@ai-sdk/openai";
import { createCloudSpeaker, createCloudTranscriber } from "@webmcp-agents/voice";
import { createRealtimeVoice } from "@webmcp-agents/voice/realtime";

/** Dictation in the chat's composer. */
export const transcriber = createCloudTranscriber({ endpoint: "/api/transcribe" });

/** The speaker button on each finished reply. */
export const speaker = createCloudSpeaker({ endpoint: "/api/speech" });

/** Voice mode: the model object holds no key; /api/realtime mints a credential per session, for the `shopper` agent. */
export const voice = createRealtimeVoice({ model: openai.experimental_realtime("gpt-realtime"), endpoint: "/api/realtime" });
