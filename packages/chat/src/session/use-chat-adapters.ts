/**
 * Which adapters a chat runs on (R-CMODEL-2, R-CMODEL-5): server model names (`model`) through the provider's agent
 * server, an on-device model (`llm`), or both as one switcher. `adapter` / `adapters` still work, with a development
 * warning. With none of them, the provider's server and its default model; an app whose provider finds no agent
 * server at the default path (and no page without a provider) keeps today's `/api/chat`.
 */
import type { Register } from "@webmcp-agents/core";
import { defaultAgentServer } from "@webmcp-agents/core/agent-server";
import { useWebAgents } from "@webmcp-agents/react";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { getDefaultAdapter } from "../adapter/cloud";
import { serverChatAdapter } from "./server-chat-adapter";
import { warnDeprecated } from "../dev";
import type { AgentAdapter } from "../types";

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
   * A model that runs on the device (`createLocalLLM` from `@webmcp-agents/local-agent`), with the agent's own
   * instructions. Alone, the chat runs on the device only; with `model`, the switcher offers both.
   */
  llm?: AgentAdapter;
}

/** The names `model` lists, in order, without repeats. */
const namesOf = (model: ChatModelOptions["model"]): string[] =>
  model === undefined ? [] : [...new Set(typeof model === "string" ? [model] : model)];

/** Where the chat's adapters come from, for the warning's wording. */
type Caller = "<AgentChat>" | "useAgentChat" | "useWebAgent";

/**
 * The chat's adapters, in switcher order: `adapter` / `adapters` as given (deprecated), else the server models of
 * `model` then `llm`, else the provider's server default.
 */
export function useChatAdapters(
  { adapter, adapters, model, llm }: ChatModelOptions & { adapter?: AgentAdapter; adapters?: readonly AgentAdapter[] },
  caller: Caller,
): readonly AgentAdapter[] {
  const provider = useWebAgents({ optional: true });
  const server = provider?.server ?? null;
  // the provider found no agent server at the default path: the app's chat is still at /api/chat
  const subscribe = useCallback((listener: () => void) => server?.subscribe(listener) ?? (() => {}), [server]);
  const state = useSyncExternalStore(
    subscribe,
    () => server?.state(),
    () => undefined,
  );
  const noServer = !provider?.endpointSet && state?.status === "error" && state.reason === "missing";
  const names = namesOf(model);
  const key = names.join("\u0000");

  if (adapters?.length || adapter) {
    const prop =
      caller === "<AgentChat>"
        ? `<AgentChat ${adapters?.length ? "adapters" : "adapter"}>`
        : `${caller}({ ${adapters?.length ? "adapters" : "adapter"} })`;
    warnDeprecated({
      api: prop,
      use: "name a server model with `model` (the server defines models), and pass an on-device model as `llm` (createLocalLLM)",
      anchor: "chat-adapter",
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `names` (a new array each render)
  return useMemo((): readonly AgentAdapter[] => {
    if (adapters?.length) return adapters;
    if (adapter) return [adapter];
    const list: AgentAdapter[] = [];
    if (names.length) {
      // without a provider, the server at the default path
      const target = server ?? defaultAgentServer();
      for (const name of names) list.push(serverChatAdapter(target, name));
    } else if (!llm) {
      list.push(server && !noServer ? serverChatAdapter(server) : getDefaultAdapter());
    }
    if (llm) list.push(llm);
    return list;
  }, [adapter, adapters, key, llm, server, noServer]);
}
