import { useWebAgents } from "./context";
import { deprecated } from "./dev";

/**
 * The catalog tool ids registered with WebMCP right now (sorted). Re-renders only when that set changes.
 *
 * @deprecated Use `useWebAgents().enabledTools`.
 */
export function useEnabledTools(): readonly string[] {
  deprecated({ api: "useEnabledTools", use: "use useWebAgents().enabledTools", anchor: "use-enabled-tools" });
  return useWebAgents().enabledTools;
}
