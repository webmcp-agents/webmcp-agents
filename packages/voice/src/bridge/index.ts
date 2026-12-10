/**
 * The bridge tools every hosted voice session gets (D35): `page_tools` and `call_page_tool`, so a session reaches page
 * tools that appeared after it started. Shared by the hosted realtime and ElevenLabs engines.
 */
export {
  BRIDGE_INSTRUCTIONS,
  BRIDGE_LIMITS,
  BRIDGE_TOOL_NAMES,
  BRIDGE_TOOLS,
  CALL_PAGE_TOOL,
  isBridgeTool,
  mayCall,
  PAGE_TOOLS,
  pageTools,
  resultForModel,
  runBridgeTool,
  textResult,
  unavailableResult,
} from "./bridge";
export type { AllowedPageTool, BridgeOptions, BridgeToolDefinition, PageToolsResult } from "./bridge";
