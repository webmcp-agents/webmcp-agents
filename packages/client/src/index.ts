/**
 * @webmcp-agents/client: the headless client. Agent runs as events, the protocol between the
 * page and an agent, and the page's tools as an agent reaches them. No React, no DOM at import.
 *
 *   import { onAgentRun } from "@webmcp-agents/client";
 *   onAgentRun((e) => analytics.track(e.type, e));
 *
 * The UI is in `@webmcp-agents/client/react` (the provider and hooks) and `@webmcp-agents/client/chat` (the widget).
 */
import "./chat/session/agent-runner";

// ---------- run telemetry (0.5.0, experimental) ----------
export { onAgentRun } from "./chat/session/run-events";
export type { AgentRunEvent, AgentRunListener, OnAgentRunOptions, RunRef, StepUsage, ToolRunsOn } from "./chat/session/run-events";
export type { OpenVoiceOptions, VoiceBridge } from "./chat/session/voice-bridge";
// ---------- the page's tools, as an agent reaches them ----------
export { callModelContextTool, listToolDescriptors } from "./chat/tools";
export type { CallToolOptions } from "./chat/tools";
export { redactToolCall } from "./chat/redact";
export type { ToolCallView } from "./chat/redact";
// ---------- the protocol and the voice contracts ----------
export type * from "./chat/types";
