/**
 * The agent server's manifest as the browser reads it (`GET` at the server's base path). The server builds it
 * (`@webmcp-agents/chat/server`); the provider reads it once and every client piece derives its URL from the same base.
 */

/** The request header a page sends a session challenge's token in, on its manifest `GET`. Named for the library, never a vendor. */
export const CHALLENGE_HEADER = "x-web-agents-challenge";

/** The manifest, version 1. */
export interface AgentServerManifest {
  version: 1;
  /** Every registered agent's id, sub-agents included. */
  agents: string[];
  chat: {
    /** On when the server has `agents` or `models` and its default model's key is set. */
    enabled: boolean;
    /** The model names, the default first. Absent with `manifest: { models: false }`. */
    models?: string[];
    /** The default model's name. Absent with `manifest: { models: false }`. */
    default?: string;
  };
  transcription: { enabled: boolean; maxDurationMs?: number };
  speech: { enabled: boolean };
  realtime: { enabled: boolean; provider?: string };
  /** On when the server has `telemetry`: the page then sends its spans to `POST <base>/telemetry`. */
  telemetry: { enabled: boolean };
  session: {
    /** True when every `POST` needs the session the manifest's response starts. */
    required: boolean;
    /** The challenge's public part, when one gates new sessions. */
    challenge?: Record<string, unknown>;
  };
}

/** The server's routes under its base path. */
export type AgentServerFeature = "chat" | "transcribe" | "speech" | "realtime" | "telemetry";
