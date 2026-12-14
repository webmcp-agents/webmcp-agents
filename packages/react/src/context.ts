import type { AgentVisuals, ToolRegistry } from "@webmcp-agents/core";
import type { AgentServerClient, AgentServerManifest } from "@webmcp-agents/core/agent-server";
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { deprecated } from "./dev";

/** Runtime control of the agent cursor the provider installed. */
export type WebAgentsVisuals = Pick<AgentVisuals, "setSpotlight" | "setYieldToUser">;

/** What the provider puts in context (`useWebAgents` adds the live `enabledTools` and `manifest`). */
export interface WebAgentsContextValue {
  /** The provider's tool registry (its `tools` catalog). */
  registry: ToolRegistry;
  /** The cursor controls, or null with `visuals={false}`. */
  visuals: WebAgentsVisuals | null;
  /** The pathname routes are matched against. */
  pathname: string;
  /** The latest `context` prop, read when a tool runs. */
  getContext(): unknown;
  /** Install the visuals now if they aren't yet: imperative tools must register after them to be animated. */
  ensureVisuals(): void;
  /**
   * The agent server at the provider's `endpoint`: its manifest, the session, every route's URL. Null with
   * `endpoint={false}`. The chat and the voice engines read it; an app reads `manifest`.
   */
  server: AgentServerClient | null;
  /** The provider was given its `endpoint` (rather than the default). */
  endpointSet: boolean;
}

/** What `useWebAgents()` returns. */
export interface WebAgentsValue extends WebAgentsContextValue {
  /** The ids of the catalog tools registered with WebMCP right now (sorted). */
  enabledTools: readonly string[];
  /** The agent server's manifest: `undefined` while it loads (or when it could not be read), the parsed manifest after. */
  manifest: AgentServerManifest | undefined;
}

/** Options for `useWebAgents`. */
export interface UseWebAgentsOptions {
  /** Return `null` outside a provider instead of throwing: for UI that also works without one. Default false. */
  optional?: boolean;
}

export const WebAgentsContext = createContext<WebAgentsContextValue | null>(null);

const NONE: readonly string[] = [];
const noop = () => () => {};
const nothing = () => undefined;

/**
 * The nearest `<WebAgentsProvider>`: its registry, cursor controls, pathname, the tools enabled right now and the agent
 * server's manifest. Throws outside one, unless called as `useWebAgents({ optional: true })`, which returns `null`
 * there. Re-renders when the enabled tools or the manifest change.
 */
export function useWebAgents(): WebAgentsValue;
export function useWebAgents(options: { optional: true }): WebAgentsValue | null;
export function useWebAgents(options?: UseWebAgentsOptions): WebAgentsValue | null;
export function useWebAgents(options: UseWebAgentsOptions = {}): WebAgentsValue | null {
  const value = useContext(WebAgentsContext);
  if (!value && !options.optional) throw new Error("useWebAgents must be used inside <WebAgentsProvider>");
  const registry = value?.registry;
  const server = value?.server;
  const enabledTools = useSyncExternalStore(registry?.subscribe ?? noop, registry?.enabled ?? (() => NONE), () => NONE);
  const subscribe = useCallback((listener: () => void) => server?.subscribe(listener) ?? (() => {}), [server]);
  const manifest = useSyncExternalStore(subscribe, server ? server.manifest : nothing, nothing);
  return useMemo(() => (value ? { ...value, enabledTools, manifest } : null), [value, enabledTools, manifest]);
}

/**
 * Like `useWebAgents`, but null outside a provider.
 *
 * @deprecated Use `useWebAgents({ optional: true })`.
 */
export function useOptionalWebAgents(): WebAgentsValue | null {
  deprecated({ api: "useOptionalWebAgents", use: "use useWebAgents({ optional: true })", anchor: "use-optional-web-agents" });
  return useWebAgents({ optional: true });
}
