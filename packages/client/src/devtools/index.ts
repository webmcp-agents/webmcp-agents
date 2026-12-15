/**
 * @webmcp-agents/client/devtools: see the WebMCP tools on a page, run them from a
 * generated form, and watch every call (yours or an agent's).
 *
 *   <WebAgentsProvider> installs the panel in development: React apps install nothing.
 *
 *   import { installWebAgentsDevtools } from "@webmcp-agents/client/devtools";
 *   if (import.meta.env.DEV) installWebAgentsDevtools();   // a page built on createWebAgents
 *
 * Options in React go on the provider: `<WebAgentsProvider devtools={{ initialOpen: true, hotkey: "Alt+Shift+D" }}>`.
 * A TanStack Devtools tab: `@webmcp-agents/client/devtools` (`webAgentsDevtoolsPlugin`).
 */
import { type DevtoolsOptions, installWebAgentsDevtools } from "./vanilla";

export { installWebAgentsDevtools };
export type { DevtoolsOptions };
export { createDevtoolsStore } from "./store";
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
export type { WebAgentsEvents } from "./event-client";
export { SchemaForm } from "./schema-form/schema-form";
export type { SchemaFormProps } from "./schema-form/schema-form";
export type { SchemaNode } from "./schema";
// ---------- React and TanStack Devtools ----------
export { type WebAgentsDevtoolsPlugin, webAgentsDevtoolsPlugin } from "./react";
