/**
 * @webmcp-agents/client/voice/realtime: the building blocks of a realtime voice engine of your own (Reference), for a
 * hosted speech-to-speech service the agent server does not offer: the bridge tools every session gets (they reach
 * page tools that appear after the session started, and `end_call` lets the agent hang up) and the session bounds. The chat's own realtime voice is built
 * from the agent server's manifest and needs nothing from here.
 */
export { BRIDGE_TOOLS, CALL_PAGE_TOOL, END_CALL, PAGE_TOOLS, resultForModel, runBridgeTool, textResult } from "../bridge";
export type { AllowedPageTool, BridgeOptions, BridgeToolDefinition } from "../bridge";
export { capLimits, createSessionBounds } from "../realtime/bounds";
export type { BoundReason, SessionBounds, SessionLimits } from "../realtime/bounds";
