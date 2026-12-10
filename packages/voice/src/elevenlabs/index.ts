/**
 * Voice mode on an ElevenLabs agent (D36): `createElevenLabsVoice`. The agent's model and prompt live on ElevenLabs;
 * the page's tools are reached through the bridge tools `setupElevenLabsAgent` registered on it.
 */
export {
  createElevenLabsVoice,
  DEFAULT_ELEVENLABS_ENDPOINT,
  ELEVENLABS_CLIENT_PACKAGE,
  ELEVENLABS_REPLY_WAIT_MS,
  elevenLabsConfirmationNote,
} from "./elevenlabs-voice";
export type { ElevenLabsClientModule, ElevenLabsConversation, ElevenLabsSessionOptions, ElevenLabsVoiceOptions } from "./elevenlabs-voice";
