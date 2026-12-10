/**
 * /api/transcribe: the chat's dictation endpoint (the cloud transcriber posts one spoken phrase at a time, as WAV),
 * behind origin, per-IP and daily budget guards. The model is `WEB_AGENTS_TRANSCRIPTION_MODEL` (default
 * `openai/gpt-4o-mini-transcribe`) with its provider's key from the server env; without the key the route answers
 * `voice_not_configured` and the chat's microphone button says voice isn't set up. Audio is never stored.
 */
import { createVercelTranscriptionRoute } from "@webmcp-agents/vercel-api";
import "@/lib/env.server";
import { observability } from "@/lib/observability";

export const { GET, POST, OPTIONS } = createVercelTranscriptionRoute({ app: "nextjs", observability });
