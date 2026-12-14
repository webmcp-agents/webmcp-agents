/**
 * @webmcp-agents/chat/server: the `/api/chat` handler (Node 22+, Vercel functions, `vite dev`).
 *
 *   export default { fetch: createChatHandler({ agents: [shopper] }) };   // or: export const POST = createChatHandler();
 */
// ---------- the agent server: one call, every feature (phase 1 of the core/client/server change) ----------
export { createWebMCPAgentServer } from "./agent-server";
export { toNodeHandler } from "./node-bridge";
export type { NodeHandler, NodeRequestLike, NodeResponseLike } from "./node-bridge";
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
export { defineServerTool } from "./server-tools";
export type { ServerTool, ServerToolConfig, ServerToolContext } from "./server-tools";
export { AGENT_SERVER_FEATURES } from "./router";
export type { AgentServerFeature } from "./router";
export { CHALLENGE_HEADER } from "./challenge";
export type { AgentServerSessionOptions, SessionChallenge } from "./challenge";
export { createMemoryLimitStore } from "./limits";
export type { AgentServerLimits, LimitHit, LimitStore } from "./limits";
export type { ServerModel } from "./server-models";
export type { ChatProviderId, KnownModelFor, ServerModelSpec } from "../model-ids";
export { createChatHandler, DEFAULT_MODEL } from "./handler";
export type { BeforeModelContext, ChatHandlerOptions, Effort, PrepareAgentContext } from "./handler";
// ---------- run telemetry (0.5.0, experimental) ----------
export { RUNTIME_CONTEXT_KEYS } from "./telemetry";
export type {
  ChatObservability,
  ChatRefusal,
  ChatRequestContext,
  ChatTelemetryMetadata,
  ChatTelemetryOptions,
  ChatTelemetrySettings,
} from "./telemetry";
export { validTraceparent } from "../shared";
export { SERVER_MESSAGES } from "./messages";
export type { ChatServerMessages } from "./messages";
export { applyAllowlist, buildAllowlist } from "./allowlist";
export type { Allowlist, AllowedTool } from "./allowlist";
export { createSessionKeeper, readCookie } from "./session";
export { TURNSTILE_HEADER, TURNSTILE_VERIFY_URL, turnstileVerify } from "./turnstile";
export type { TurnstileOptions } from "./turnstile";
export type { ChatSession, ChatSessionOptions, SessionKeeper } from "./session";
export { buildSystemPrompt, DEFAULT_SYSTEM_PROMPT, SKILLS_HEADING } from "./system-prompt";
export type { SkillListing } from "./system-prompt";
// ---------- agent skills ----------
export { defineSkill, MAX_REMOTE_BYTES, MAX_SKILLS, remoteSkill, remoteSkills, SKILL_INDEX_PATH, skillsFrom } from "./skills";
export type {
  RemoteSkill,
  RemoteSkillIndex,
  RemoteSkillOptions,
  RemoteSkillsOptions,
  Skill,
  SkillDefinition,
  SkillSource,
  SkillSources,
  SkillsFromOptions,
} from "./skills";
export { SERVER_TOOL_NAMES } from "../shared";
export { chatRequestSchema, chatTraceSchema, isCrossSite, LIMITS, TRACE_ID } from "./validate";
export type { ChatRequest } from "./validate";
export {
  AGENT_ID,
  DELEGATE_PREFIX,
  DELEGATION_NOTE,
  defineWebAgent,
  delegateTool,
  delegateToolName,
  flattenWebAgents,
  isDelegateTool,
  selectTools,
  SKILL_NAME,
} from "../agent";
export type { WebAgent, WebAgentConfig } from "../agent";
export { toToolLoopAgent, toToolLoopAgentSettings, toToolSet } from "./web-agent";
export type { ToToolLoopAgentOptions, WebAgentSettings } from "./web-agent";
export {
  _resetModelCache,
  checkModel,
  displayName,
  listModels,
  ModelUnavailableError,
  modelAvailability,
  parseModelId,
  PROVIDERS,
  providerOptionsFor,
  resolveModel,
} from "./models";
export type {
  CheckModelOptions,
  ModelAvailability,
  ModelCatalogEntry,
  ModelCheck,
  ParsedModelId,
  ProviderOptions,
  ProviderSpec,
  ReasoningLevel,
} from "./models";
export type { KnownModelId, ModelId } from "../model-ids";
export {
  parseVoiceModelId,
  providersFor,
  resolveRealtimeModel,
  resolveSpeechModel,
  resolveTranscriptionModel,
  voiceModelAvailability,
} from "./models";
export type {
  CatalogProviderId,
  LanguageModelInstance,
  ProviderLanguageModel,
  ProviderSpeechModel,
  ProviderTranscriptionModel,
  SpeechModelInstance,
  TranscriptionModelInstance,
  VoiceModelKind,
} from "./models";
export {
  createTranscriptionHandler,
  DEFAULT_TRANSCRIPTION_MODEL,
  maskedProviderError,
  readWavHeader,
  TRANSCRIPTION_LANGUAGE_HEADER,
  TRANSCRIPTION_LIMITS,
  VOICE_CALL_TELEMETRY,
} from "./transcription-handler";
export type { TranscriptionHandlerOptions, VoiceObservability, VoicePhraseInfo, VoiceSpanInfo } from "./transcription-handler";
export { createSpeechHandler, DEFAULT_SPEECH_MODEL, SPEECH_MAX_CHARS } from "./speech-handler";
export type { SpeechHandlerOptions, SpeechRequestContext } from "./speech-handler";
export {
  createRealtimeHandler,
  DEFAULT_REALTIME_MODEL,
  REALTIME_BRIDGE_INSTRUCTIONS,
  REALTIME_BRIDGE_TOOLS,
  REALTIME_LIMITS,
  REALTIME_VOICE_NOTE,
} from "./realtime-handler";
export type {
  RealtimeAllowedTool,
  RealtimeEndpointInfo,
  RealtimeHandlerOptions,
  RealtimeModelSource,
  RealtimeRequestContext,
  RealtimeTokenResponse,
} from "./realtime-handler";
export { createElevenLabsHandler, ELEVENLABS_API_URL, ELEVENLABS_KEY_ENV, elevenLabsKey } from "./elevenlabs-handler";
export type {
  ElevenLabsAllowedTool,
  ElevenLabsEndpointInfo,
  ElevenLabsHandlerOptions,
  ElevenLabsRequestContext,
  ElevenLabsTokenResponse,
} from "./elevenlabs-handler";
export { ELEVENLABS_TOOL_TIMEOUT_SECS, elevenLabsBridgeTools, ElevenLabsSetupError, setupElevenLabsAgent } from "./elevenlabs-setup";
export type { ElevenLabsSetupOptions, ElevenLabsSetupResult, ElevenLabsSetupTool } from "./elevenlabs-setup";
export type {
  KnownRealtimeModelId,
  KnownSpeechModelId,
  KnownTranscriptionModelId,
  RealtimeModelId,
  SpeechModelId,
  TranscriptionModelId,
} from "../model-ids";
