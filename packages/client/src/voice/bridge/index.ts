/**
 * The bridge tools every hosted voice session gets (D35): `page_tools` and `call_page_tool`, so a session reaches page
 * tools that appeared after it started, and `end_call`, so the agent can hang up. Shared by the hosted realtime and ElevenLabs engines.
 */
export {
  BRIDGE_INSTRUCTIONS,
  BRIDGE_LIMITS,
  BRIDGE_TOOLS,
  CALL_PAGE_TOOL,
  END_CALL,
  PAGE_TOOLS,
  pageTools,
  resultForModel,
  runBridgeTool,
  textResult,
} from "./bridge";
export type { AllowedPageTool, BridgeOptions, BridgeToolDefinition } from "./bridge";
