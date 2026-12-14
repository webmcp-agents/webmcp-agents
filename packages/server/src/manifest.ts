/**
 * The manifest (`GET` at the server's base path): what the server offers, read once by the browser. Built when the
 * server is created and public: it lists the model names the app chose, never a provider, a model id, a key or a
 * key's name.
 */

import type { AgentServerManifest } from "@webmcp-agents/core/agent-server";

/** The manifest, version 1: its shape is core's, which the browser reads. */
export type { AgentServerManifest };

/** What the manifest is built from. */
export interface ManifestParts {
  agents: string[];
  chat: { on: boolean; enabled: boolean; names: string[]; showModels: boolean };
  transcription?: { enabled: boolean; maxDurationMs: number };
  speech?: { enabled: boolean };
  realtime?: { enabled: boolean; provider: string };
  telemetry: { enabled: boolean };
  session: { required: boolean; challenge?: Readonly<Record<string, unknown>> };
}

/** The manifest for these parts: a feature that is off reads `{ enabled: false }`. */
export function buildManifest(parts: ManifestParts): AgentServerManifest {
  const { chat } = parts;
  return {
    version: 1,
    agents: parts.agents,
    chat: {
      enabled: chat.on && chat.enabled,
      ...(chat.on && chat.showModels && { models: chat.names, default: chat.names[0] }),
    },
    transcription: parts.transcription?.enabled ? { enabled: true, maxDurationMs: parts.transcription.maxDurationMs } : { enabled: false },
    speech: { enabled: parts.speech?.enabled ?? false },
    realtime: parts.realtime?.enabled ? { enabled: true, provider: parts.realtime.provider } : { enabled: false },
    telemetry: { enabled: parts.telemetry.enabled },
    session: {
      required: parts.session.required,
      ...(parts.session.challenge && { challenge: { ...parts.session.challenge } }),
    },
  };
}
