/**
 * @webmcp-agents/server: the agent server (Node 22+, Bun, Deno, edge runtimes, `vite dev`).
 *
 *   export default createWebMCPAgentServer({ agents: [shopper], models: { fast: { model: "openai/gpt-5.5-mini" } } });
 *
 * Agents are defined with `defineWebAgent` from `@webmcp-agents/core/agent`; the Vite dev plugin is
 * `@webmcp-agents/server/vite`, and the test kit `@webmcp-agents/server/testing`.
 */
// ---------- the agent server: one call, every feature ----------
export { createWebMCPAgentServer } from "./agent-server";
export type {
  AgentServerOptions,
  AgentServerTelemetry,
  AgentServerVoiceOptions,
  BeforeContext,
  BeforeFeature,
  RealtimeFeatureOptions,
  RequestHook,
  SpeechFeatureOptions,
  TranscriptionFeatureOptions,
  WebMCPAgentServer,
} from "./agent-server";
export type { AgentServerManifest } from "./manifest";
export type { AgentServerFeature } from "./router";
export type { AgentServerSessionOptions, SessionChallenge } from "./challenge";
export type { AgentServerLimits, LimitHit, LimitStore } from "./limits";
export type { ServerModel } from "./server-models";
export type { ChatProviderId, KnownModelFor, ServerModelSpec } from "@webmcp-agents/core/internal";
export type { Effort } from "./handler";
export type { RealtimeModelSource } from "./realtime-handler";
export type {
  KnownRealtimeModelId,
  KnownSpeechModelId,
  KnownTranscriptionModelId,
  RealtimeModelId,
  SpeechModelId,
  TranscriptionModelId,
} from "@webmcp-agents/core/internal";
export type { LanguageModelInstance, SpeechModelInstance, TranscriptionModelInstance } from "./models";
// ---------- mounting it outside a Fetch runtime ----------
export { toNodeHandler } from "./node-bridge";
export type { NodeHandler, NodeRequestLike, NodeResponseLike } from "./node-bridge";
// ---------- server tools ----------
export { defineServerTool } from "./server-tools";
export type { ServerTool, ServerToolConfig, ServerToolContext } from "./server-tools";
// ---------- agent skills ----------
export { defineSkill, remoteSkills, skillsFrom } from "./skills";
export type {
  RemoteSkill,
  RemoteSkillIndex,
  RemoteSkillsOptions,
  Skill,
  SkillDefinition,
  SkillSource,
  SkillSources,
  SkillsFromOptions,
} from "./skills";
// ---------- the models a server can reach ----------
export { listModels } from "./models";
export type { ModelCatalogEntry } from "./models";
// ---------- telemetry: the types of the `telemetry` option ----------
export type { ObservabilityConfig, VoiceRequestInfo } from "./observability/types";
export type {
  ChatObservability,
  ChatRefusal,
  ChatRequestContext,
  ChatTelemetryMetadata,
  ChatTelemetryOptions,
  ChatTelemetrySettings,
} from "./telemetry";
export type { VoiceObservability } from "./transcription-handler";
export type {
  Attributes,
  AttributeValue,
  CustomAttributes,
  OtlpTarget,
  ReadableSpanLike,
  Sampling,
  SamplingContext,
  SpanExporter,
  SpanProcessor,
  TracerProvider,
  TracerProviderOption,
} from "@webmcp-agents/core/internal";
