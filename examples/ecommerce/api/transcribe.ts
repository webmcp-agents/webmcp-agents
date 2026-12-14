// /api/transcribe on Vercel: dictation's endpoint (one spoken phrase at a time, never stored) behind origin, per-IP
// and daily budget guards. The model is WEB_AGENTS_TRANSCRIPTION_MODEL (default openai/gpt-4o-mini-transcribe).
import { createVercelTranscriptionRoute } from "@webmcp-agents/vercel-api";

export const { GET, POST, OPTIONS } = createVercelTranscriptionRoute({ app: "ecommerce" });
