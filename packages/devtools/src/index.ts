/**
 * @webmcp-agents/devtools: see the WebMCP tools on a page, run them from a
 * generated form, and watch every call (yours or an agent's).
 *
 *   <WebAgentsProvider> installs the panel in development: React apps install nothing.
 *
 *   import { installWebAgentsDevtools } from "@webmcp-agents/devtools";
 *   if (import.meta.env.DEV) installWebAgentsDevtools();   // a page built on createWebAgents
 *
 * Options in React go on the provider: `<WebAgentsProvider devtools={{ initialOpen: true, hotkey: "Alt+Shift+D" }}>`.
 * A TanStack Devtools tab: `@webmcp-agents/devtools/react` (`webAgentsDevtoolsPlugin`).
 */
import { installAgentVisuals } from "@webmcp-agents/core";
import { deprecated } from "./dev";
import type { DevtoolsVisuals } from "./store";
import { type DevtoolsOptions, installWebAgentsDevtools } from "./vanilla";

export { installWebAgentsDevtools };
export type { DevtoolsOptions };
export { createDevtoolsStore, DEFAULT_SETTINGS } from "./store";
export type {
  CallFill,
  CallRecord,
  CallStatus,
  DevtoolsSettings,
  DevtoolsState,
  DevtoolsStore,
  DevtoolsStoreOptions,
  DevtoolsTab,
  DevtoolsVisuals,
  TimelineMarker,
  ToolView,
} from "./store";
export type { ControlView, FieldView, FlagView } from "./inspect";
export { bridgeStoreToEventClient, webAgentsEventClient } from "./event-client";
export type { WebAgentsEvents } from "./event-client";
export { SchemaForm } from "./schema-form/schema-form";
export type { SchemaFormProps } from "./schema-form/schema-form";
export { defaultValueFor } from "./schema-form/defaults";
export { parseSchema } from "./schema";
export type { SchemaNode } from "./schema";
export { toAgentInvokeCode, toAgentRunCode, toExecuteToolCode } from "./copy-as-code";

/** @deprecated Options of the old agent console; use `installWebAgentsDevtools`. */
export interface AgentConsoleOptions {
  /** Drives the Spotlight switch. */
  spotlight?: { initial: boolean; set(on: boolean): void };
}

/**
 * The old agent console: `installWebAgentsDevtools` installs the panel and `window.agent` (open on load here).
 *
 * @deprecated Call `installWebAgentsDevtools({ initialOpen: true })`; in React the provider installs it.
 */
export function installAgentConsole({ spotlight }: AgentConsoleOptions = {}): () => void {
  deprecated({
    api: "installAgentConsole",
    use: "call installWebAgentsDevtools(), which installs the panel and window.agent (the provider does it in React)",
    anchor: "install-agent-console",
  });
  // Another handle on the page's visuals applies the option and releases at once (installs are ref-counted).
  const visuals: DevtoolsVisuals | null = spotlight
    ? {
        setSpotlight: (value) => spotlight.set(value !== false),
        setYieldToUser: (value) => installAgentVisuals({ yieldToUser: value }).destroy(),
      }
    : null;
  return installWebAgentsDevtools({ visuals, initialOpen: true, initialSettings: { spotlight: spotlight?.initial } });
}
