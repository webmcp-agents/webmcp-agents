/**
 * The server's own list of tools a page may offer the model (`createWebMCPAgentServer({ tools })`). The page still sends
 * its live tools with every request (they change as the page changes); the allowlist decides which of them reach the
 * model and, for tools the server knows, what the model is told about them:
 *
 *   - a tool from `defineWebTool` is pinned: its description and input schema come from the server, whatever the
 *     request says (nobody can smuggle a prompt in through a tool description);
 *   - a tool id (a string) is allowed with the page's own description and schema, capped by `chatRequestSchema`:
 *     for tools defined inline in a component (`useWebTool({ name, description, … })`);
 *   - anything else the request lists is dropped. A call the model makes to it anyway answers `Error [unavailable]`.
 *
 * An empty page tool list is always fine: the chat works without tools (the model just talks).
 */
import type { WebTool } from "@webmcp-agents/core";
import { type WebAgent } from "@webmcp-agents/core/agent";
import { DELEGATE_PREFIX } from "@webmcp-agents/core/internal";
import type { ToolDescriptor } from "@webmcp-agents/core/internal";

/** What `createWebMCPAgentServer({ tools })` takes: tools from `defineWebTool`, or tool ids, mixed freely. */
export type AllowedTool = string | WebTool;

/** By name: the pinned descriptor, or null for "the page's own". */
export type Allowlist = ReadonlyMap<string, ToolDescriptor | null>;

const isWebTool = (value: unknown): value is WebTool =>
  typeof value === "object" && value !== null && (value as WebTool).kind === "web-tool" && typeof (value as WebTool).id === "string";

/**
 * The allowlist for `tools` plus every tool id a registered agent lists (`defineWebAgent({ tools: [...] })`: the
 * server defined those too). A pinned tool wins over the same id given as a string.
 */
export function buildAllowlist(tools: readonly AllowedTool[], agents: Iterable<WebAgent>): Allowlist {
  const allowed = new Map<string, ToolDescriptor | null>();
  const allow = (name: string) => {
    if (!allowed.has(name)) allowed.set(name, null);
  };
  for (const agent of agents) if (Array.isArray(agent.tools)) for (const name of agent.tools) allow(name);
  for (const tool of tools) {
    if (typeof tool === "string") allow(tool);
    else if (isWebTool(tool)) {
      allowed.set(tool.id, { name: tool.id, description: tool.description, inputSchema: tool.jsonSchema });
    } else throw new TypeError("[web-agents/chat] every entry of `tools` must be a tool id or a tool from defineWebTool().");
  }
  return allowed;
}

/** The page's tools the allowlist lets through, pinned ones replaced by the server's descriptor; page order kept. */
export function applyAllowlist(tools: readonly ToolDescriptor[], allowlist: Allowlist): ToolDescriptor[] {
  const out: ToolDescriptor[] = [];
  for (const tool of tools) {
    if (!allowlist.has(tool.name)) continue;
    out.push(allowlist.get(tool.name) ?? tool);
  }
  return out;
}

// ---------- the agent server's allowlist: each agent's own list (createWebMCPAgentServer) ----------

/**
 * The ids of the chat's built-in UI components (`@webmcp-agents/client/ui`): the page offers them as tools when the
 * chat's `ui` has them. Written out here so the server never imports the catalog.
 */
export const CATALOG_COMPONENT_IDS: readonly string[] = [
  "ask_choice",
  "ask_confirmation",
  "ask_form",
  "show_card",
  "show_details",
  "show_list",
  "show_notice",
  "show_table",
];

/** What `agentToolsFor` knows of the server. */
export interface AgentAllowlistContext {
  /** Every registered agent, sub-agents included. Empty: every page tool is offered. */
  agents: ReadonlyMap<string, WebAgent>;
  /** The ids of chat UI components: the built-in ones and every id a registered agent's `ui` names. */
  catalog: ReadonlySet<string>;
}

/** The catalog ids the server recognizes: the built-in components, then every id a registered agent's `ui` names. */
export function catalogIds(agents: Iterable<WebAgent>): Set<string> {
  const ids = new Set(CATALOG_COMPONENT_IDS);
  for (const agent of agents) for (const id of agent.ui ?? []) ids.add(id);
  return ids;
}

/** A tool object's descriptor: its own description and input schema, never the page's. */
const pinned = (tool: WebTool): ToolDescriptor => ({ name: tool.id, description: tool.description, inputSchema: tool.jsonSchema });

/**
 * The page tools one agent may be offered (R-AGENT-4, R-UI-8), page order kept:
 *
 *   - a tool its `tools` lists as a `WebTool` object, with the object's description and schema (pinned);
 *   - a tool its `tools` lists by id, with the page's own descriptor (capped by `chatRequestSchema`);
 *   - an agent without a `tools` list: every page tool (a filter function still runs over them, phase 1);
 *   - a chat UI component the page offers, unless the agent's `ui` leaves it out;
 *   - nothing else: a call to it answers `Error [unavailable]`.
 *
 * With no agent named, the union over every registered agent. With no agent registered, every page tool.
 * `delegate_to_*` tools are left out: the chat core rebuilds an agent's delegates from the server's registry.
 */
export function agentToolsFor(
  agent: WebAgent | undefined,
  offered: readonly ToolDescriptor[],
  context: AgentAllowlistContext,
): ToolDescriptor[] {
  const page = offered.filter((t) => !t.name.startsWith(DELEGATE_PREFIX));
  if (context.agents.size === 0) return page;
  const whose = agent ? [agent] : [...context.agents.values()];
  const chosen = new Map<string, ToolDescriptor>();
  const uiAllowed = (name: string): boolean => whose.some((a) => a.ui === undefined || a.ui.includes(name));
  for (const a of whose) {
    const own = page.filter((t) => !context.catalog.has(t.name) || (Array.isArray(a.tools) && a.tools.includes(t.name)));
    let listed: ToolDescriptor[] = own;
    if (Array.isArray(a.tools)) {
      const ids = new Set(a.tools);
      listed = own.filter((t) => ids.has(t.name)).map((t) => (a.webTools?.[t.name] ? pinned(a.webTools[t.name]!) : t));
    }
    for (const t of listed) if (!chosen.has(t.name)) chosen.set(t.name, t);
  }
  const out: ToolDescriptor[] = [];
  for (const t of page) {
    const kept = chosen.get(t.name) ?? (context.catalog.has(t.name) && uiAllowed(t.name) ? t : undefined);
    if (kept) out.push(kept);
  }
  return out;
}
