/**
 * The chat's contracts as the client exports them: the adapter protocol (shared with the server, so it lives in
 * `@webmcp-agents/core/internal`) and the voice contracts the speech features build on.
 */
export type {
  AdapterStatus,
  AgentAdapter,
  AgentMessage,
  AgentPart,
  AgentRunRequest,
  AgentStreamPart,
  ModelChoice,
  QuoteInput,
  QuotePart,
  SendOptions,
  ToolCallState,
  ToolDescriptor,
  ToolOutput,
  VoiceLanguages,
} from "@webmcp-agents/core/internal";
export type * from "./voice-types";
