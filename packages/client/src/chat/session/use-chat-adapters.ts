/**
 * Which adapters a chat runs on (R-CMODEL-2, R-CMODEL-5): server model names (`model`) through the provider's agent
 * server, an on-device model (`llm`), or both as one switcher. With neither, the provider's server and its default
 * model (without a provider, the page's current agent server, else the default one at `/api/agents`). Under a provider
 * with `endpoint={false}` there is no server: without `llm` the chat is off and says so, and nothing is requested.
 */
import type { Register } from "@webmcp-agents/core";
import { currentAgentServer, defaultAgentServer } from "@webmcp-agents/core/agent-server";
import { useWebAgents } from "../../react/context";
import { useMemo } from "react";
import { serverChatAdapter } from "./server-chat-adapter";
import type { AgentAdapter } from "@webmcp-agents/core/internal";
import { en } from "../customize/en";

/** The chat with no server and no `llm` (`endpoint={false}`): off, with the reason, and it never sends. */
const OFF: AgentAdapter = {
  id: "server",
  label: "",
  status: () => ({ state: "unavailable", reason: en.errors.chat_disabled, code: "chat_disabled" }),
  subscribe: () => () => {},
  // biome-ignore lint/correctness/useYield: the status keeps the composer from sending; a run here ends at once
  async *run() {},
};

/**
 * A server model name: the keys of the server's `models` when the app registers its server's type, else any string.
 *
 * @example
 * // src/webmcp-agents.d.ts: one type-only line, no server code reaches the browser
 * declare module "@webmcp-agents/core" {
 *   interface Register { server: typeof import("../api/agents/[...path]").default }
 * }
 */
export type ModelName = Register extends { server: { "~models": infer M } } ? Extract<keyof M, string> : string;

/** What a chat takes to choose its model. */
export interface ChatModelOptions {
  /**
   * A server model name (`createWebMCPAgentServer({ models })`), or several for a switcher whose first is selected.
   * Requests carry the name, never a provider or a model id. Default: the server's default model.
   */
  model?: ModelName | readonly ModelName[];
  /**
   * A model that runs on the device (`createLocalLLM` from `@webmcp-agents/client/local`), with the agent's own
   * instructions. Alone, the chat runs on the device only; with `model`, the switcher offers both.
   */
  llm?: AgentAdapter;
}

/** The names `model` lists, in order, without repeats. */
const namesOf = (model: ChatModelOptions["model"]): string[] =>
  model === undefined ? [] : [...new Set(typeof model === "string" ? [model] : model)];

/** The chat's adapters, in switcher order: the server models of `model` then `llm`, else the provider's server default. */
export function useChatAdapters({ model, llm }: ChatModelOptions): readonly AgentAdapter[] {
  const provider = useWebAgents({ optional: true });
  // `endpoint={false}`: the provider has no server, and the chat does not fall back to one
  const off = provider !== null && provider !== undefined && provider.server === null;
  // without a provider, the page's current server (as `agent.invoke` reads it), else the one at the default path
  const server = off ? null : (provider?.server ?? currentAgentServer() ?? null);
  const names = namesOf(model);
  const key = names.join("\u0000");

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names` (a new array each render)
  return useMemo((): readonly AgentAdapter[] => {
    if (off) return llm ? [llm] : [OFF];
    const list: AgentAdapter[] = [];
    const target = server ?? defaultAgentServer();
    if (names.length) for (const name of names) list.push(serverChatAdapter(target, name));
    else if (!llm) list.push(serverChatAdapter(target));
    if (llm) list.push(llm);
    return list;
  }, [key, llm, server, off]);
}
