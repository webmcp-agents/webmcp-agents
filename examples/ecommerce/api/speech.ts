// /api/speech on Vercel: read-aloud's endpoint (text to speech, a sentence at a time) behind the same guards as
// dictation. The model is WEB_AGENTS_SPEECH_MODEL (default openai/gpt-4o-mini-tts).
import { createVercelSpeechRoute } from "@webmcp-agents/vercel-api";

export const { GET, POST, OPTIONS } = createVercelSpeechRoute({ app: "ecommerce" });
