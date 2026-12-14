/**
 * The chat's voice pieces, made once per page. Dictation posts each phrase to /api/agents/transcribe; voice mode is a
 * hosted realtime session that /api/agents/realtime mints. Neither holds a key: the agent server (app/api/agents)
 * reads them from the server env. Nothing here touches the microphone: the chat asks for it when the person presses a voice button.
 */
import { openai } from "@ai-sdk/openai";
import { createCloudTranscriber } from "@webmcp-agents/voice";
import { createRealtimeVoice } from "@webmcp-agents/voice/realtime";

/** Dictation in the chat's composer (the agent-speech-input block). */
export const transcriber = createCloudTranscriber({ endpoint: "/api/agents/transcribe" });

/** Voice mode (the agent-conversation-bar block): the model object holds no key; /api/agents/realtime mints a credential per session. */
export const voice = createRealtimeVoice({ model: openai.experimental_realtime("gpt-realtime"), endpoint: "/api/agents/realtime" });
