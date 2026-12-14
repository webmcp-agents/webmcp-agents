/**
 * The manifest (`GET` at the server's base path): what the server offers, read once by the browser. Built when the
 * server is created and public: it lists the model names the app chose, never a provider, a model id, a key or a
 * key's name.
 */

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
