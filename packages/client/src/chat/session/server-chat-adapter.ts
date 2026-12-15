/**
 * One shared adapter per agent server and model name, React-free: `<AgentChat>`'s hooks and `agent.invoke` both use
 * it, and `agent.invoke`'s module is reachable from `/server` (a lazy import in `agent.ts`), where React hooks may not be.
 */
import type { AgentServerClient } from "@webmcp-agents/core/agent-server";
import { createServerChatAdapter } from "../adapter/server";
import type { AgentAdapter } from "@webmcp-agents/core/internal";

/** Each server model's adapter, one per server and name: two chats share its status and its page checks. */
const cache = new WeakMap<AgentServerClient, Map<string, AgentAdapter>>();
const DEFAULT_MODEL = "\u0000default";

/** The shared adapter for `model` (or the server's default) on `server`. */
export function serverChatAdapter(server: AgentServerClient, model?: string): AgentAdapter {
  const byName = cache.get(server) ?? new Map<string, AgentAdapter>();
  cache.set(server, byName);
  const key = model ?? DEFAULT_MODEL;
  const adapter = byName.get(key) ?? createServerChatAdapter({ server, model });
  byName.set(key, adapter);
  return adapter;
}
