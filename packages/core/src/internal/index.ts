/**
 * @webmcp-agents/core/internal: what `@webmcp-agents/client` and `@webmcp-agents/server` both run, so neither imports the
 * other: the chat's wire protocol (messages, parts, the stream, limits, error codes, the AI SDK UI message conversion),
 * a run's event shapes, and the telemetry layer's shared conventions and helpers.
 *
 * Not an app API: its names and shapes follow the two packages, which release with this one. Apps import the public
 * entries (`@webmcp-agents/client`, `@webmcp-agents/server`, `@webmcp-agents/client/telemetry/semconv`).
 */
export * from "./errors";
export type * from "./run-types";
export * from "./shared";
export * from "./telemetry/semconv";
export type * from "./telemetry/types";
export * from "./telemetry/util";
export type * from "./types";
export * from "./wire";
export * from "./bridge";
// ---------- the agent module's internals: delegation, tool selection, ids, quotes (Hidden: not in `/agent`) ----------
export {
  AGENT_ID,
  DELEGATE_PREFIX,
  DELEGATION_NOTE,
  delegateTool,
  delegateToolName,
  flattenWebAgents,
  foldSubAgents,
  isDelegateTool,
  SKILL_NAME,
  selectTools,
} from "../agent/web-agent";
export { escapeQuoted, QUOTES_NOTE, type QuoteData, quoteBlock, quoteBlocks, quotePagePath } from "../agent/quote-format";
export { textLanguage } from "../agent/language";
// ---------- the agent module's shared helpers: speech languages and the model ids per feature ----------
export { AUTO_LANGUAGE, languageName, primaryLanguage, supportsLanguage } from "../agent/language";
export type {
  ChatProviderId,
  KnownModelFor,
  KnownRealtimeModelId,
  KnownSpeechModelId,
  KnownTranscriptionModelId,
  RealtimeModelId,
  ServerModelSpec,
  SpeechModelId,
  TranscriptionModelId,
} from "../agent/model-ids";
