/**
 * /api/speech: text to speech for the cloud speaker (read-aloud, and a cascade's voice), behind origin, per-IP and
 * daily budget guards. The model is `WEB_AGENTS_SPEECH_MODEL` (default `openai/gpt-4o-mini-tts`) with its provider's
 * key from the server env; without it the route answers `voice_not_configured`.
 */
import { createVercelSpeechRoute } from "@webmcp-agents/vercel-api";
import "@/lib/env.server";
import { observability } from "@/lib/observability";

export const { GET, POST, OPTIONS } = createVercelSpeechRoute({ app: "nextjs", observability });
