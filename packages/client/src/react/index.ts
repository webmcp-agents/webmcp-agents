/**
 * @webmcp-agents/client/react: WebMCP tools for React apps.
 *
 *   <WebAgentsProvider tools={tools} availableTools={[tools.getCart]}>
 *   const addToCart = useWebTool({ id: "add_to_cart", …, execute: add });   addToCart.invoke({ quantity: 2 });
 *   useToolAnswer();                   useAgentEvents(listener);
 */
export type {} from "./jsx";
// `agent.invoke` (core/agent) runs the browser loop once any client entry has loaded
import "../chat/session/agent-runner";

export { WebAgentsProvider } from "./provider";
export type { ProviderDevtoolsOptions, WebAgentsProviderProps } from "./provider";
export { useWebAgents } from "./context";
export type { UseWebAgentsOptions, WebAgentsContextValue, WebAgentsValue, WebAgentsVisuals } from "./context";
export type { AgentServerChallenge, AgentServerManifest } from "@webmcp-agents/core/agent-server";
export { useWebTool } from "./use-web-tool";
export type { UseWebToolOptions, WebToolState } from "./use-web-tool";
export { useToolAnswer } from "./use-tool-answer";
export type { ToolAnswer } from "./use-tool-answer";
export { useAgentEvents } from "./use-agent-events";
export { usePathname } from "./use-pathname";

// The common path in one import.
export { defineWebTool, WebToolError } from "@webmcp-agents/core";
export type { ToolErrorCode } from "@webmcp-agents/core";
export type {
  AvailableTools,
  FieldTarget,
  PolyfillOption,
  Register,
  ToolLocator,
  WebTool,
  WebToolCatalog,
  WebToolConfig,
  WebToolContext,
} from "@webmcp-agents/core";
