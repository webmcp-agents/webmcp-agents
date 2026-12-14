/**
 * `useAgentChat`: the chat as a `useChat`-shaped API, so a page can render it with its own components (shadcn/ui's AI
 * patterns, or anything that reads AI SDK `UIMessage`s). It owns what `<AgentChat>` owns: the adapter choice (and its
 * memory), the session, the adapter's status and models, the suggestions. `<AgentChat>` is built on it.
 *
 * The messages are canonical AI SDK `UIMessage`s. What web-agents adds (a tool parked on the page waiting for the
 * person's click, a sub-agent's nested run) is read with `toolPhase(part)`, so the message shape stays what every AI
 * component expects.
 */
import type { AgentServerClient } from "@webmcp-agents/core/agent-server";
import { useWebAgents } from "@webmcp-agents/react";
import { useCallback, useMemo, useState } from "react";
import { toUIMessages } from "../adapter/wire";
import type { WebAgent } from "../agent";
import { suggestionsFor } from "../hooks/use-suggestions";
import { chatErrorCode } from "../customize/errors";
import { createTranslator } from "../customize/translate";
import type { ChatErrorCode, ChatLocale, ChatMessagesInput, Translate } from "../customize/types";
import type { AdapterStatus, AgentAdapter, AgentMessage, AgentPart, ModelChoice, QuoteInput, ToolDescriptor } from "../types";
import { type ConfirmProps, confirmControls, type DeclineProps } from "./confirm-controls";
import { canRestoreTo, type SessionError } from "./reducer";
import type { RestoreResult } from "./restore-journal";
import type { ChatRestoreSnapshots } from "./restore-snapshot";
import { type AgentSession, useAgentSession } from "./use-agent-session";
import { type ChatModelOptions, useChatAdapters } from "./use-chat-adapters";
import type { UIMessage } from "ai";
import type { ChatCatalogInput, ChatUICall } from "../ui/types";

const ADAPTER_KEY = "web-agents:chat:adapter";

/** Options for `useAgentChat`. */
export interface UseAgentChatOptions extends ChatRestoreSnapshots, ChatModelOptions {
  /**
   * One agent adapter.
   *
   * @deprecated Name a server model with `model`, and pass an on-device model as `llm` (`createLocalLLM`).
   */
  adapter?: AgentAdapter;
  /**
   * Several adapters (cloud, on-device…); the person's choice is remembered in localStorage. The first is the default.
   *
   * @deprecated Give `model` a list of server model names, and `llm` for the device: the switcher offers them all.
   */
  adapters?: readonly AgentAdapter[];
  /** The page's agent (`defineWebAgent`). */
  agent?: WebAgent;
  /** sessionStorage key for the conversation; `false` keeps it in memory. Default "web-agents:chat". */
  storageKey?: string | false;
  /**
   * Overrides of the message catalog, for the text this hook words: `error.text` and the built-in suggestion. Missing
   * keys stay English. Default: English.
   */
  messages?: ChatMessagesInput;
  /** BCP 47, for plurals and number formatting in that text. Default "en" (an invalid tag is "en"). */
  locale?: ChatLocale;
  /**
   * Components the model may show in the conversation (`@webmcp-agents/chat/ui`): offered as tools, rendered from
   * `toolPhase(part).ui`, answered by the person. Default: none.
   */
  ui?: ChatCatalogInput;
}

/** The last run's failure, worded: the session's error with its catalog code and the catalog's text for it. */
export interface AgentChatError extends SessionError {
  /** The failure as a catalog code (`unknown` when the adapter gave none or one the catalog does not have). */
  code: ChatErrorCode;
  /** `errors[code]` from the catalog in `messages` and `locale`: what to show the person. */
  text: string;
  /**
   * The server's explanation, shown as is under `text`: a model error's status and provider message, then a
   * suggested model id. Only a development server sends one, so a page needs no development check of its own.
   */
  detail?: string;
}

/** Where a tool call is, in web-agents terms, for a part that `UIMessage` can't express on its own. */
export interface ToolPhase {
  /**
   * `parked`: waiting for the person's click on the page (a confirmation). `awaiting-answer`: waiting for the person
   * to answer something the chat shows itself (a catalog component); nothing on the page is parked.
   */
  phase: "running" | "parked" | "awaiting-answer" | "done" | "error" | "cancelled";
  /** While parked: what the person should click on the page. */
  prompt?: string;
  /**
   * While parked on core's confirm gate: spread on your own Confirm button. The person's trusted click on it confirms,
   * as a click on the page control does; there is no function to call. Absent for any other wait.
   */
  confirmProps?: ConfirmProps;
  /** With `confirmProps`: spread on your own Decline button; its click ends the call as cancelled. */
  declineProps?: DeclineProps;
  /** A sub-agent's nested run behind a `delegate_to_<id>` call: its id and its messages as `UIMessage`s. */
  agent?: { id: string; messages: UIMessage[] };
  /**
   * A catalog call (`ui`): the component, its checked input, its state and `answer`. Render it with your own
   * primitives, or with `ui.component.render(ui)`. Absent for any other call.
   */
  ui?: ChatUICall;
}

/** The chat, `useChat`-shaped. */
export interface AgentChat {
  /**
   * A catalog component waits for the person (`ui`): keep the composer usable. `sendMessage` and `stop` answer it
   * `cancel` first, and the run ends without another model step (`sendMessage` then runs the new message).
   */
  awaitingAnswer: boolean;
  /** The conversation as AI SDK UI messages: text, reasoning, `dynamic-tool` parts. */
  messages: UIMessage[];
  /** AI SDK `ChatStatus` names: `submitted` while the first part is awaited, `streaming`, `ready`, `error`. */
  status: "submitted" | "streaming" | "ready" | "error";
  /** The last run's failure: `text` is what to show (from the catalog, by code); `message` is the adapter's own words. */
  error?: AgentChatError;
  /** The translate function for `messages` and `locale`, for a custom UI's own strings. */
  t: Translate;
  /**
   * Send a message. `quotes`: passages quoted from the page, sent as their own parts before the text (they render as
   * `data-quote` parts of the user message). Blank text sends nothing, quotes or not.
   */
  sendMessage(input: { text: string; quotes?: readonly QuoteInput[] }): void;
  stop(): void;
  /** Retry: resume the interrupted turn from its last finished tool call (nothing is done twice). */
  regenerate(): void;
  /** Start a new conversation. */
  clear(): void;
  /**
   * Restore to before the user message `messageId`: stop, truncate the thread, rewind the dropped span's fills (and
   * tool `revert`s without `applySnapshot`), reapply that turn's URL / optional app snapshot, return the dropped
   * text for the composer. `undefined` when `canRestore(messageId)` is false.
   */
  restore(messageId: string): Promise<RestoreResult | undefined>;
  /**
   * Whether `restore(messageId)` would do anything: a user message with something after it and no confirmed action
   * (an order placed, a flight booked) from it on. Show a restore control only where this is true.
   */
  canRestore(messageId: string): boolean;
  /** The tools the model sees right now. */
  tools: ToolDescriptor[];
  /** Starter prompts, from the page's tools. */
  suggestions: string[];
  adapters: readonly AgentAdapter[];
  adapter: AgentAdapter;
  selectAdapter(id: string): void;
  adapterStatus: AdapterStatus;
  /** The adapter's models, when it offers several (`AgentAdapter.models`). */
  models: readonly ModelChoice[];
  selectModel?(id: string): Promise<void>;
  /** Start the adapter's opt-in setup (a model download); aborting `signal` cancels it. Absent when the adapter needs none. */
  prepare?(signal?: AbortSignal): Promise<void>;
  agent?: WebAgent;
  /** The web-agents state of a tool part: parked on the page, cancelled, a nested sub-agent run. */
  toolPhase(part: UIMessage["parts"][number]): ToolPhase | undefined;
  /** The underlying session, for UIs that render the chat's own message shape (what `<AgentChat>` does). */
  session: AgentSession;
  /**
   * The provider's agent server (`<WebAgentsProvider endpoint>`), whose manifest says which voice features the server
   * offers: `useDictation({ chat })`, `useReadAloud({ chat })` and `useVoiceMode({ chat })` read it. Undefined without
   * a provider, or with `endpoint={false}`.
   */
  server: AgentServerClient | undefined;
}

const readChoice = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** Every tool part of the session's messages, nested runs included, by call id. */
function indexToolParts(messages: readonly AgentMessage[], into = new Map<string, ToolPart>()): Map<string, ToolPart> {
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type !== "tool") continue;
      into.set(p.id, p);
      if (p.agent) indexToolParts(p.agent.messages, into);
    }
  }
  return into;
}

/** A conversation with one of `adapters` about this page, as AI SDK UI messages (what `<AgentChat>` renders; use it for your own UI). */
export function useAgentChat(
  { adapter, adapters, model, llm, agent, storageKey, getSnapshot, applySnapshot, messages: catalog, locale, ui }: UseAgentChatOptions = {},
  /** Who asks, for the deprecation's wording (`<AgentChat>` passes its own name). */
  caller: "<AgentChat>" | "useAgentChat" = "useAgentChat",
): AgentChat {
  const t = useMemo(() => createTranslator(catalog, locale), [catalog, locale]);
  const server = useWebAgents({ optional: true })?.server ?? undefined;
  const all = useChatAdapters({ adapter, adapters, model, llm }, caller);
  // the person's last choice, when that adapter is still offered
  const [adapterId, setAdapterId] = useState(() => {
    const saved = readChoice(ADAPTER_KEY);
    return all.some((a) => a.id === saved) ? saved! : all[0]!.id;
  });
  const current = all.find((a) => a.id === adapterId) ?? all[0]!;
  const selectAdapter = useCallback((id: string): void => {
    setAdapterId(id);
    try {
      localStorage.setItem(ADAPTER_KEY, id);
    } catch {
      // storage blocked: the choice lasts for this page
    }
  }, []);

  const session = useAgentSession(current, { storageKey, agent, getSnapshot, applySnapshot, ui });
  const streaming = session.status === "streaming";
  const last = session.messages.at(-1);
  // "submitted" until the first part of the reply arrives (the user message is the last one)
  const status = streaming ? (last?.role === "user" ? "submitted" : "streaming") : session.status === "error" ? "error" : "ready";

  const messages = useMemo(() => toUIMessages(session.messages, { forRendering: true, streaming }), [session.messages, streaming]);
  const index = useMemo(() => indexToolParts(session.messages), [session.messages]);
  const toolPhase = useCallback(
    (part: UIMessage["parts"][number]): ToolPhase | undefined => {
      if (part.type !== "dynamic-tool" && !part.type.startsWith("tool-")) return undefined;
      const id = (part as { toolCallId?: string }).toolCallId;
      const own = id ? index.get(id) : undefined;
      if (!own) return undefined;
      const phase: ToolPhase["phase"] =
        own.state === "awaiting-confirmation" ? "parked" : own.state === "running" ? "running" : own.state === "done" ? "done" : own.state;
      return {
        phase,
        prompt: own.state === "awaiting-confirmation" ? own.prompt : undefined,
        ...confirmControls(own, t),
        agent: own.agent ? { id: own.agent.id, messages: toUIMessages(own.agent.messages, { forRendering: true, streaming }) } : undefined,
        ui: session.uiCall(own),
      };
    },
    [index, streaming, t, session.uiCall],
  );

  const sendMessage = useCallback(
    (input: { text: string; quotes?: readonly QuoteInput[] }) =>
      session.send(input.text, input.quotes ? { quotes: input.quotes } : undefined),
    [session.send],
  );
  const canRestore = useCallback((messageId: string) => canRestoreTo(session.messages, messageId), [session.messages]);
  const suggestions = useMemo(() => suggestionsFor(session.tools, t("suggestions.fallback")), [session.tools, t]);
  const error = useMemo((): AgentChatError | undefined => {
    if (!session.error) return undefined;
    const code = chatErrorCode(session.error.code);
    return { ...session.error, code, text: t(`errors.${code}`) };
  }, [session.error, t]);
  const models = current.models?.() ?? [];

  return {
    awaitingAnswer: session.awaitingAnswer,
    messages,
    status,
    error,
    t,
    sendMessage,
    stop: session.stop,
    regenerate: session.retry,
    clear: session.reset,
    restore: session.restore,
    canRestore,
    tools: session.tools,
    suggestions,
    adapters: all,
    adapter: current,
    selectAdapter,
    adapterStatus: session.adapterStatus,
    models,
    selectModel: current.selectModel ? (id) => current.selectModel!(id) : undefined,
    prepare: current.prepare ? (signal) => current.prepare!(signal) : undefined,
    agent,
    toolPhase,
    session,
    server,
  };
}
