/**
 * A conversation with an agent about this page: the adapter runs the model
 * loop, the page's tools run through `callModelContextTool` (cursor and all),
 * and core agent events mark a call that's waiting for the person to confirm.
 * The conversation survives route changes and reloads (sessionStorage).
 *
 * With a WebAgent (`defineWebAgent`), the model sees only the agent's tools, plus one `delegate_to_<id>` tool per
 * sub-agent. A delegate call runs the sub-agent's own loop on the same adapter, right here: its page tools still run
 * under the cursor, and its stream is kept nested under the call, so the chat can show it.
 */
import { getRegisteredWebTool, onAgentEvent, whenModelContext } from "@webmcp-agents/core";
import { getRedactor } from "@webmcp-agents/core/redact";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ChatCatalog, ChatCatalogInput, ChatUICall } from "../ui/types";
import type { WebAgent } from "@webmcp-agents/core/agent";
import { foldSubAgents, selectTools } from "@webmcp-agents/core/internal";
import { en } from "../customize/en";
import { newId } from "@webmcp-agents/core/internal";
import { listToolDescriptors } from "../tools";
import type {
  AdapterStatus,
  AgentAdapter,
  AgentMessage,
  AgentPart,
  AgentStreamPart,
  SendOptions,
  ToolDescriptor,
  ToolOutput,
} from "@webmcp-agents/core/internal";
import { useAdapterStatus } from "./use-adapter-status";
import {
  allToolParts,
  canRestoreTo,
  initialSession,
  resumable,
  type SessionError,
  type SessionState,
  sessionReducer,
  userMessage,
} from "./reducer";
import {
  bindRestoreJournal,
  messageText,
  RestoreJournal,
  type RestoreResult,
  reverseFills,
  reverseToolCalls,
  toolsAfter,
  withoutRevert,
} from "./restore-journal";
import { clearAppSnapshots, type ChatRestoreSnapshots, loadAppSnapshots, reapplyCheckpoint, saveAppSnapshots } from "./restore-snapshot";
import { type ChatToolRegistry, createChatToolRegistry, offeredTools, warnDroppedChatTools } from "./chat-tools";
import { registerCatalog, spokenAnswerOutput, toCatalog, uiCallOf } from "./chat-ui";
import { answerServerCall } from "./server-confirm";
import { pagePath, type RunAgentResult, runAgent, toolsSettled } from "./run-agent";
import { runId } from "./run-events";
import { createVoiceBridge, type ObservedVoiceBridge, type OpenVoiceOptions, type VoiceBridge, type VoiceTurn } from "./voice-bridge";

/** Options for `useAgentSession`. */
export interface UseAgentSessionOptions extends ChatRestoreSnapshots {
  /** sessionStorage key for the conversation; `false` keeps it in memory only. Default "web-agents:chat". */
  storageKey?: string | false;
  /** The agent for this page (`defineWebAgent`): its tool subset, instructions and sub-agents. Default: every page tool, no instructions. */
  agent?: WebAgent;
  /**
   * @internal Tools the chat answers itself (`createChatToolRegistry` in ./chat-tools): offered with the page's
   * tools, answered here (see `RunAgentOptions.chatTools`). Keep one registry for the session's life. The chat's own
   * features fill it (the UI catalog); not public API yet. Default: the session's own registry.
   */
  chatTools?: ChatToolRegistry;
  /**
   * Components the model may show in the conversation and ask the person through (`@webmcp-agents/client/ui`: the
   * built-in `catalog`, a few of its components, or your own from `defineChatComponent`). Each is offered to the model
   * as a tool beside the page's (a page tool with the same name wins) and through the agent's `tools` filter; a call
   * renders through `uiCall(part)` and is answered by the person. Default: none (no catalog tool is offered).
   */
  ui?: ChatCatalogInput;
}

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** A live conversation: state plus the actions a chat UI needs. */
export interface AgentSession {
  messages: AgentMessage[];
  status: SessionState["status"];
  error?: SessionError;
  /** The tools the model sees right now: the page's tools and the chat's (`chatTools`) through the agent's filter, plus its delegate tools. */
  tools: ToolDescriptor[];
  adapterStatus: AdapterStatus;
  /** The agent in use, when one was set. */
  agent?: WebAgent;
  /**
   * A catalog component waits for the person's answer (R-UI-4): the composer stays usable. Sending a message, or
   * Stop, answers every waiting component `cancel` and ends the run without another model step; a send then starts
   * the new run (D13).
   */
  awaitingAnswer: boolean;
  /**
   * The catalog call behind a tool part, to render (`ui`): its component, checked input, state and `answer`.
   * `undefined` for any other part, and for a call whose name a page tool has now (the page's tool answered it).
   */
  uiCall(part: ToolPart): ChatUICall | undefined;
  /**
   * Answer a `confirm: true` server call waiting in the chat (R-STOOL-6), from the click on its card: pass the click's
   * native event. Only the person's own trusted click inside library UI counts (a script's `.click()` answers
   * nothing). True when it answered; the next request then runs the tool (Confirm) or tells the model no (Decline).
   */
  answerServerCall(part: ToolPart, approve: boolean, event: Event): boolean;
  /**
   * Send the person's message and run the agent on it. `options.quotes`: passages quoted from the page, sent as their
   * own parts before the text (capped to `LIMITS`). While a catalog component waits for an answer, it is answered
   * `cancel`, the run ends, then this message runs (D13). Otherwise ignored while a run streams, a restore is under
   * way, or `text` is blank: quotes alone never send.
   */
  send(text: string, options?: SendOptions): void;
  /**
   * Stop the run. While a catalog component waits, it is answered `cancel` and the run ends on that answer (the
   * history keeps it); otherwise the run is aborted and its open calls show as cancelled.
   */
  stop(): void;
  /** Run the interrupted turn again from its last finished tool call (see `resumable`): nothing is done twice. */
  retry(): void;
  /**
   * Cursor-like restore: stop the run, drop that user turn and everything after it, rewind the fills of every call
   * in it (and, without `applySnapshot`, each done call's optional `revert`), reapply the turn's URL / optional app
   * snapshot, and return the dropped text for the composer. `undefined` (nothing done) when `canRestoreTo` says no:
   * nothing comes after the message, or a confirmed action (an order placed, a flight booked) does; or while another
   * restore is under way. `send` waits for a restore to finish.
   */
  restore(messageId: string): Promise<RestoreResult | undefined>;
  /** Start a new conversation. */
  reset(): void;
  /**
   * Voice mode's link to this conversation (R-VOICE-3, R-VOICE-4): the `VoiceContext` to hand a `VoiceEngine`'s
   * `start`, and `close()` for when that session is over. Both sides' words become messages here, the engine's tool
   * calls run as a typed turn's do (cards, the confirm gate, redaction, the agent's tool selection), and the cascade's
   * turns are this session's own runs. One per voice session: `<AgentChat voice>` (its voice-mode hook) calls it in
   * the person's press. Closing leaves the conversation as it is, to go on typing.
   */
  openVoice(options: OpenVoiceOptions): VoiceBridge;
}

/** The text of a tool result, for a `tool-error` part (as the cloud adapter words it). */
/** The agent a voice session acts as: its sub-agents folded in, since a hosted session cannot delegate. */
const voiceAgent = (agent: WebAgent | undefined): WebAgent | undefined => agent && foldSubAgents(agent);

const outputText = (output: ToolOutput): string =>
  output.content
    .map((c) => (c.type === "text" ? c.text : ""))
    .filter(Boolean)
    .join("\n");

/**
 * The same catalog while its components are the same ones: `ui={[askChoice, showCard]}` written inline is a new array
 * on every render, and registering it again each time would loop (a registration re-renders).
 */
function useStableCatalog(given: ChatCatalogInput | undefined): ChatCatalog | undefined {
  const ui = toCatalog(given);
  const kept = useRef(ui);
  const prev = kept.current;
  if (ui !== prev && !(ui && prev && ui.length === prev.length && ui.every((c, i) => c === prev[i]))) kept.current = ui;
  return kept.current;
}

const MAX_STORED = 60;

function load(key: string | false): SessionState {
  if (!key || typeof sessionStorage === "undefined") return initialSession;
  try {
    const messages = JSON.parse(sessionStorage.getItem(key) ?? "[]") as AgentMessage[];
    // a reload ended any call that was running: show it as cancelled
    return Array.isArray(messages) ? sessionReducer({ messages, status: "idle" }, { type: "stop" }) : initialSession;
  } catch {
    return initialSession;
  }
}

/** Where the conversation's id is kept, next to its messages (whose stored format stays as in 0.4.0). */
const conversationKey = (key: string | false): string | false => key && `${key}:conversation`;

/** Ids the server accepts (`trace` in the request body): a stored value that is not one is replaced. */
const VALID_ID = /^[a-zA-Z0-9_.-]{1,64}$/;

/**
 * The conversation's id: the stored one when the conversation was restored from storage, else a new one (stored).
 * Storage that throws (a private window, a quota) keeps the id in memory only.
 */
function loadConversation(key: string | false, fresh = false): string {
  const slot = conversationKey(key);
  if (!slot || typeof sessionStorage === "undefined") return runId("conversation");
  try {
    const stored = fresh ? null : sessionStorage.getItem(slot);
    if (stored && VALID_ID.test(stored)) return stored;
    const id = runId("conversation");
    sessionStorage.setItem(slot, id);
    return id;
  } catch {
    return runId("conversation");
  }
}

/** A conversation with `adapter` about this page (what <AgentChat> renders; use it to build your own chat UI). */
export function useAgentSession(
  adapter: AgentAdapter,
  { storageKey = "web-agents:chat", agent, chatTools: givenTools, ui: givenUi, getSnapshot, applySnapshot }: UseAgentSessionOptions = {},
): AgentSession {
  const [state, dispatch] = useReducer(sessionReducer, storageKey, load);
  const latest = useRef(state);
  latest.current = state;

  // ---------- the chat's own tools: the UI catalog (D12) ----------
  const [ownTools] = useState(createChatToolRegistry);
  const chatTools = givenTools ?? ownTools;
  const ui = useStableCatalog(givenUi);
  useEffect(() => (ui?.length ? registerCatalog(chatTools, ui) : undefined), [chatTools, ui]);
  // a tool added or removed, a call that starts or stops waiting: render again (the offered tools, `awaitingAnswer`)
  const [chatToolsVersion, setChatToolsVersion] = useState(0);
  useEffect(() => chatTools.subscribe(() => setChatToolsVersion((v) => v + 1)), [chatTools]);
  // an agent whose `tools` list keeps none of them: the model is never offered one (R-UI-8), said once in development
  // biome-ignore lint/correctness/useExhaustiveDependencies: rechecked when the registry changes (its version)
  useEffect(() => {
    if (agent?.tools) warnDroppedChatTools(agent.id, selectTools(agent, offeredTools([], chatTools)), chatTools);
  }, [agent, chatTools, chatToolsVersion]);

  // ---------- persistence ----------
  useEffect(() => {
    if (!storageKey) return;
    // A conversation interrupted by a reload has no live tool calls: store finished messages only.
    sessionStorage.setItem(storageKey, JSON.stringify(state.messages.slice(-MAX_STORED)));
  }, [state.messages, storageKey]);

  // ---------- the page's tools ----------
  const [pageTools, setPageTools] = useState<ToolDescriptor[]>([]);
  const toolsRef = useRef(pageTools);
  const refreshTools = useCallback(async (): Promise<ToolDescriptor[]> => {
    const next = await listToolDescriptors().catch(() => []);
    toolsRef.current = next;
    setPageTools(next);
    return next;
  }, []);
  useEffect(() => {
    const listening = new AbortController();
    // Once the page has document.modelContext: the provider may still be loading the polyfill.
    const stopWaiting = whenModelContext((mc) => {
      void refreshTools();
      mc.addEventListener("toolchange", () => void refreshTools(), { signal: listening.signal });
    });
    return () => {
      stopWaiting();
      listening.abort();
    };
  }, [refreshTools]);

  // ---------- adapter status ----------
  const adapterStatus = useAdapterStatus(adapter);

  // ---------- confirmation parking, from the agent cursor ----------
  useEffect(
    () =>
      onAgentEvent((e) => {
        if (latest.current.status !== "streaming") return;
        if (e.type === "park")
          dispatch({ type: "toolPhase", name: e.tool, state: "awaiting-confirmation", prompt: e.prompt, confirm: e.confirm });
        else if (e.type === "start") dispatch({ type: "toolPhase", name: e.tool, state: "running" });
      }),
    [],
  );

  // ---------- fill journal + app snapshots (chat restore) ----------
  const journal = useRef(new RestoreJournal());
  // lazy: `useRef(load…)` would read and parse sessionStorage on every render (every streamed part)
  const [loadedApps] = useState(() => loadAppSnapshots(storageKey));
  const apps = useRef(loadedApps);
  /** A restore is rewinding the page: `send` waits for it (else its turn could be cut off, or run on a half-restored page). */
  const restoring = useRef(false);
  const snapshots = useRef({ getSnapshot, applySnapshot });
  snapshots.current = { getSnapshot, applySnapshot };
  useEffect(() => bindRestoreJournal(journal.current), []);
  // Re-hydrate if the storage key changes (rare); keep the same map otherwise.
  useEffect(() => {
    apps.current = loadAppSnapshots(storageKey);
  }, [storageKey]);

  // ---------- the conversation's id (run events, `trace`): kept across reloads and restores, new on reset ----------
  // made on first use (a run), never while rendering: a random id in render breaks prerendering (Next.js refuses
  // `crypto.randomUUID()` there) and would differ between the server's HTML and the browser's
  const conversation = useRef<string | undefined>(undefined);
  const storedKey = useRef(storageKey);
  const conversationId = useCallback((): string => (conversation.current ??= loadConversation(storedKey.current)), []);
  useEffect(() => {
    if (storedKey.current === storageKey) return;
    storedKey.current = storageKey;
    conversation.current = undefined;
  }, [storageKey]);

  // ---------- runs ----------
  const controller = useRef<AbortController | null>(null);
  /** The current run's wrap-up (D13): aborting it answers its waiting questions `cancel` and ends it on that. */
  const wrapUp = useRef<AbortController | null>(null);
  /**
   * A message sent while a question waited, or a voice turn sent while a run streamed: it runs once the current run
   * has ended (wrapped up, or cut at its next step boundary).
   */
  const queued = useRef<{ text: string; options?: SendOptions; turn?: VoiceTurn } | null>(null);
  /** Ends the current run at its next step boundary (barge-in, or a voice turn that replaces it). */
  const interruptRun = useRef<AbortController | null>(null);
  /** Tool calls a voice engine made (`VoiceContext.callTool`): stopped by Stop, restore, reset and unmount only. */
  const voiceCalls = useRef(new Set<AbortController>());
  /**
   * The calls voice engines made, by id, with when each started (`performance.now()`): only these can be answered by
   * speech, and only by words the person started saying after the call began (a typed run's question or a server
   * confirmation never is; the late transcript of the request that made the agent ask never answers its own question).
   */
  const voiceCallStarts = useRef(new Map<string, number>());
  /** Open voice sessions' bridges: each hears about every change of the conversation (its tool events). */
  const bridges = useRef(new Set<ObservedVoiceBridge>());
  /** Counts runs, so a run that ended only stamps the page while no newer run has started. */
  const runs = useRef(0);
  /**
   * The conversation as the last run left it, until a render shows it: a voice turn that arrives in between (the run
   * ended a moment ago, React has not rendered its last parts) runs on this, not on the stale rendered state.
   */
  const afterRun = useRef<AgentMessage[] | null>(null);
  /** Replies marked cut short since they were last rendered: every new run's history carries the mark. */
  const cut = useRef(new Set<string>());
  useEffect(
    () => () => {
      controller.current?.abort();
      for (const call of voiceCalls.current) call.abort();
      for (const bridge of bridges.current) bridge.close();
    },
    [],
  );
  /** Add the person's message to `history` and run it (set below: `run` and `send` both need it). */
  const start = useRef<(history: AgentMessage[], text: string, options?: SendOptions, turn?: VoiceTurn) => void>(() => {});

  /**
   * One stream part into the conversation, as a run reports it: the fill journal (restore), the committed mark of a
   * confirm-gated or destructive call that finished (`canRestoreTo`), the part itself. Typed runs and a voice
   * engine's calls both go through it.
   */
  const recordPart = useCallback((part: AgentStreamPart, within?: string) => {
    if (part.type === "tool-call") journal.current.beginCall(part.id, part.name);
    /** A confirm-gated or destructive call that finished: the person committed to it (`canRestoreTo`). */
    let committed: string | undefined;
    if (part.type === "tool-result" || part.type === "tool-error") {
      const name = allToolParts(latest.current.messages).find((p) => p.id === part.id)?.name;
      if (name) journal.current.endCall(part.id, name);
      const tool = name && part.type === "tool-result" ? getRegisteredWebTool(name) : undefined;
      if (tool?.requireConfirmation || tool?.destructive) committed = part.id;
    }
    dispatch({ type: "part", part, within });
    if (committed) dispatch({ type: "committed", id: committed });
  }, []);

  const run = useCallback(
    async (messages: AgentMessage[], turn?: VoiceTurn) => {
      controller.current?.abort();
      const ctrl = new AbortController();
      controller.current = ctrl;
      const wrap = new AbortController();
      wrapUp.current = wrap;
      const cutRun = new AbortController();
      interruptRun.current = cutRun;
      const runId = ++runs.current;
      let outcome: RunAgentResult | undefined;
      /** The run reported its end (`finish` or `error`): else the session ends it itself, or it would stay streaming. */
      let reported = false;
      const interrupt = turn ? AbortSignal.any([cutRun.signal, turn.interrupt]) : cutRun.signal;
      turn?.onStart?.();
      try {
        // the loop is shared with `agent.invoke` and `useWebAgent` (./run-agent); this session renders its parts
        outcome = await runAgent({
          adapter,
          agent,
          messages,
          signal: ctrl.signal,
          wrapUp: wrap.signal,
          interrupt,
          listTools: refreshTools,
          chatTools,
          onToolPhase: ({ id, name, state }) => {
            if (controller.current === ctrl) dispatch({ type: "toolPhase", id, name, state });
          },
          conversation: conversationId(),
          onPart: (part, within) => {
            if (controller.current !== ctrl) return;
            if (!within && (part.type === "finish" || part.type === "error")) reported = true;
            recordPart(part, within);
            if (turn && !within && part.type === "text-delta") turn.onDelta(part.delta);
          },
        });
      } finally {
        const live = controller.current === ctrl;
        // every end is reported (R-VOICE-2): an adapter that threw on its own abort, a loop that threw, ends here
        if (live && !reported) {
          if (outcome?.reason === "error" || !outcome)
            dispatch({
              type: "part",
              part: { type: "error", error: outcome?.error ?? en.errors.unknown, ...(outcome?.code && { code: outcome.code }) },
            });
          else dispatch({ type: "part", part: { type: "finish", reason: outcome.reason } });
        }
        if (live) afterRun.current = outcome?.messages ?? null;
        if (controller.current === ctrl) controller.current = null;
        if (wrapUp.current === wrap) wrapUp.current = null;
        if (interruptRun.current === cutRun) interruptRun.current = null;
        // cut short: the reply the person did not let finish is marked, so the next request tells the model
        const last = outcome?.messages.at(-1);
        if (outcome?.interrupted && last?.role === "assistant") dispatch({ type: "interrupted", id: last.id });
        turn?.onEnd(outcome);
      }
      // A message sent while a question waited (D13): the run recorded the `cancel` answer and ended without asking
      // the model again; run the message now, on the history the run ended with.
      const next = queued.current;
      if (next && runs.current === runId) {
        queued.current = null;
        const page = pagePath();
        dispatch({ type: "ended", page });
        let history = sessionReducer(
          { messages: outcome?.messages ?? latest.current.messages, status: "idle" },
          { type: "ended", page },
        ).messages;
        const last = history.at(-1);
        if (outcome?.interrupted && last?.role === "assistant")
          history = sessionReducer({ messages: history, status: "idle" }, { type: "interrupted", id: last.id }).messages;
        if (next.turn?.interrupt.aborted) next.turn.onEnd(undefined);
        else start.current(history, next.text, next.options, next.turn);
        return;
      }
      // Where this run left the page, once a navigation its last call started has landed: the next message is
      // compared with it (`withPageMoves`). A newer run (or a reset) owns the conversation by then: leave it be.
      await toolsSettled();
      if (runs.current === runId) dispatch({ type: "ended", page: pagePath() });
    },
    [adapter, agent, chatTools, refreshTools, recordPart, conversationId],
  );

  start.current = (history, text, options, turn) => {
    const id = newId("u");
    const page = pagePath();
    try {
      apps.current.set(id, snapshots.current.getSnapshot?.());
      saveAppSnapshots(storageKey, apps.current);
    } catch (err) {
      console.error("[web-agents] getSnapshot threw", getRedactor().error(err));
    }
    const quotes = options?.quotes;
    afterRun.current = null;
    // replies cut short since the last render: the model is told (the reducer has the same marks)
    const marked = cut.current.size
      ? history.map((m) => (cut.current.has(m.id) && !m.interrupted ? { ...m, interrupted: true as const } : m))
      : history;
    dispatch({ type: "send", id, text, page, quotes });
    void run([...marked, userMessage(id, text, page, quotes)], turn);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: currentHistory reads refs only, fresh at each call
  const send = useCallback(
    (text: string, options?: SendOptions) => {
      const trimmed = text.trim();
      if (!trimmed || restoring.current) return;
      if (latest.current.status === "streaming" && controller.current) {
        // a question waits for the person (D13): answer it `cancel`, let the run end on that, then run this message
        if (!wrapUp.current || queued.current || chatTools.waiting().length === 0) return;
        queued.current = { text: trimmed, options };
        wrapUp.current.abort();
        return;
      }
      start.current(currentHistory(), trimmed, options);
    },
    [chatTools],
  );

  // Retry continues the interrupted turn from its last finished tool call (see `resumable`): nothing is done twice.
  const retry = useCallback(() => {
    const { messages, status } = latest.current;
    if (!messages.some((m) => m.role === "user") || status === "streaming") return;
    dispatch({ type: "retry" });
    void run(resumable(messages));
  }, [run]);

  /** The conversation now: the last run's own result while a render has not caught up with it. */
  const currentHistory = (): AgentMessage[] => {
    const rendered = latest.current;
    const ran = afterRun.current;
    if (!ran || rendered.status !== "streaming") return rendered.messages;
    return sessionReducer({ messages: ran, status: "idle" }, { type: "ended", page: pagePath() }).messages;
  };

  /**
   * A voice turn (`VoiceContext.send`): the person's words as a typed message. While a run streams it is cut at its
   * next step boundary (a question waiting in the chat is answered `cancel`, D13) and this message runs after it; a
   * newer voice turn replaces one still waiting. During a restore, or with blank text, it never runs.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: currentHistory reads refs only, fresh at each call
  const sendTurn = useCallback(
    (text: string, turn: VoiceTurn) => {
      const trimmed = text.trim();
      if (!trimmed || restoring.current) return turn.onEnd(undefined);
      // decided from the live run, never from rendered state (which lags a run that just ended)
      if (controller.current) {
        // a phrase already waiting is kept: both go as one message, in the order they were said (R-VOICE-3)
        const waiting = queued.current;
        waiting?.turn?.onEnd(undefined);
        queued.current = waiting ? { text: `${waiting.text} ${trimmed}`, options: waiting.options, turn } : { text: trimmed, turn };
        if (wrapUp.current && chatTools.waiting().length > 0) wrapUp.current.abort();
        else interruptRun.current?.abort();
        return;
      }
      start.current(currentHistory(), trimmed, undefined, turn);
    },
    [chatTools],
  );

  /** Stop at once: the run is aborted and its open calls show as cancelled (restore and reset need it gone now). */
  const halt = useCallback(() => {
    queued.current?.turn?.onEnd(undefined);
    for (const call of voiceCalls.current) call.abort();
    voiceCalls.current.clear();
    queued.current = null;
    controller.current?.abort();
    controller.current = null;
    wrapUp.current = null;
    dispatch({ type: "stop" });
  }, []);

  const stop = useCallback(() => {
    queued.current?.turn?.onEnd(undefined);
    queued.current = null;
    // a question waits (D13): answer it `cancel` and let the run end on that answer, without another model step
    if (wrapUp.current && chatTools.waiting().length > 0) {
      wrapUp.current.abort();
      return;
    }
    halt();
  }, [chatTools, halt]);

  const restore = useCallback(
    async (messageId: string): Promise<RestoreResult | undefined> => {
      // one restore at a time; and never past a confirmed action (an order placed, a flight booked)
      if (restoring.current) return undefined;
      const { messages } = latest.current;
      if (!canRestoreTo(messages, messageId)) return undefined;
      const idx = messages.findIndex((m) => m.id === messageId);
      const target = messages[idx]!;
      restoring.current = true;
      try {
        halt();
        // the reply a voice session may still be saying belongs to the turns being rewound: voice mode ends
        for (const bridge of bridges.current) bridge.reset();
        // Truncate first: the thread updates at once, and `send` stays shut (`restoring`) until the page is back, so
        // a message typed meanwhile can't be cut off by this restore or run against a half-restored page.
        dispatch({ type: "restore", beforeId: messageId });
        const app = apps.current.get(messageId);
        apps.current.forget(messages.slice(idx).map((m) => m.id));
        saveAppSnapshots(storageKey, apps.current);

        // Every call's fills (cancelled ones typed too); `revert` only for done calls.
        const calls = toolsAfter(messages, messageId);
        // Snapshot-first when the host provides applySnapshot: only rewind fills, then rehydrate
        // url+app. Calling tool.revert as well fights SPA routers (history.back vs navigate).
        const applySnapshot = snapshots.current.applySnapshot;
        let reverted: string[] = [];
        let skipped: string[];
        if (applySnapshot) {
          reverseFills(calls, journal.current);
          skipped = withoutRevert(calls);
        } else {
          ({ reverted, skipped } = await reverseToolCalls(calls, journal.current));
        }
        journal.current.forget(calls.map((p) => p.id));

        let snapshotApplied = false;
        try {
          snapshotApplied = await reapplyCheckpoint({ url: target.page, app }, applySnapshot, {
            afterRevert: reverted.length > 0,
          });
        } catch (err) {
          console.error("[web-agents] applySnapshot threw", getRedactor().error(err));
        }
        return { restoredText: messageText(target), reverted, skipped, snapshotApplied };
      } finally {
        restoring.current = false;
      }
    },
    [halt, storageKey],
  );

  const reset = useCallback(() => {
    halt();
    cut.current.clear();
    // the conversation a voice session speaks for is gone: voice mode ends (its reply must not go on playing)
    for (const bridge of bridges.current) bridge.reset();
    journal.current.clear();
    apps.current.clear();
    clearAppSnapshots(storageKey);
    conversation.current = loadConversation(storageKey, true);
    dispatch({ type: "reset" });
  }, [halt, storageKey]);

  // ---------- voice mode: the bridge an engine's session talks to (./voice-bridge) ----------
  /**
   * One call a voice engine made, run as a typed turn runs it: a one-call run of `runAgent` (so a chat tool, a
   * delegate, a refused server name and a page tool under the cursor resolve exactly as in a typed turn), its card in
   * the reply `messageId`, its park shown through the run's steps. Stopped only by Stop, a restore, a reset, unmount.
   */
  const runVoiceCall = useCallback(
    async (call: { id: string; name: string; input: unknown }, messageId: string): Promise<ToolOutput> => {
      const ctrl = new AbortController();
      voiceCalls.current.add(ctrl);
      voiceCallStarts.current.set(call.id, performance.now());
      let output: ToolOutput = { content: [{ type: "text", text: "Error [cancelled]: Cancelled by the user." }], isError: true };
      const one: AgentAdapter = {
        id: adapter.id,
        label: adapter.label,
        async *run(req): AsyncGenerator<AgentStreamPart> {
          // the card goes in the voice reply (already in the conversation); this run's own copy needs the message too
          yield { type: "message-start", messageId };
          yield { type: "tool-call", messageId, ...call };
          output = await req.callTool(call);
          yield output.isError
            ? { type: "tool-error", id: call.id, error: outputText(output) }
            : { type: "tool-result", id: call.id, output };
          yield { type: "finish", reason: "stop" };
        },
      };
      try {
        await runAgent({
          adapter: one,
          // a hosted session runs its sub-agents' tools itself (it cannot delegate)
          agent: voiceAgent(agent),
          messages: [],
          signal: ctrl.signal,
          listTools: refreshTools,
          chatTools,
          conversation: conversationId(),
          onToolPhase: ({ id, name, state }) => dispatch({ type: "toolPhase", id, name, state }),
          onStep: (step) => {
            if (step.id !== call.id) return;
            if (step.state === "awaiting-confirmation")
              dispatch({
                type: "toolPhase",
                id: step.id,
                name: step.tool,
                state: step.state,
                prompt: step.prompt,
                ...(step.confirm && { confirm: true }),
              });
            else if (step.state === "running") dispatch({ type: "toolPhase", id: step.id, name: step.tool, state: "running" });
          },
          onPart: (part, within) => {
            if (part.type === "message-start" || part.type === "finish" || part.type === "step-start" || part.type === "step-finish")
              return;
            recordPart(part, within);
          },
        });
      } finally {
        voiceCalls.current.delete(ctrl);
        voiceCallStarts.current.delete(call.id);
      }
      return output;
    },
    [adapter, agent, chatTools, refreshTools, recordPart, conversationId],
  );

  const voiceHost = useRef({ runVoiceCall, sendTurn, agent, chatTools });
  voiceHost.current = { runVoiceCall, sendTurn, agent, chatTools };
  const openVoice = useCallback(
    (options: OpenVoiceOptions): VoiceBridge => {
      const bridge = createVoiceBridge(
        {
          get agent() {
            return voiceHost.current.agent;
          },
          messages: () => latest.current.messages,
          dispatch(action) {
            if (action.type === "interrupted") cut.current.add(action.id);
            dispatch(action);
          },
          offeredTools: () => selectTools(voiceAgent(voiceHost.current.agent), offeredTools(toolsRef.current, voiceHost.current.chatTools)),
          subscribeTools(listener) {
            const listening = new AbortController();
            const stopWaiting = whenModelContext((mc) => mc.addEventListener("toolchange", listener, { signal: listening.signal }));
            const offChat = voiceHost.current.chatTools.subscribe(listener);
            return () => {
              stopWaiting();
              listening.abort();
              offChat();
            };
          },
          async settleTools() {
            await toolsSettled();
            await refreshTools();
          },
          runCall: (call, messageId) => voiceHost.current.runVoiceCall(call, messageId),
          sendTurn: (text, turn) => voiceHost.current.sendTurn(text, turn),
          answerWaiting(text, spokenAt) {
            // noise and echo come back as punctuation or a stray syllable: no letters, no answer
            if (!/\p{L}{2}|\p{N}/u.test(text)) return;
            const registry = voiceHost.current.chatTools;
            for (const id of registry.waiting()) {
              const asked = voiceCallStarts.current.get(id);
              const answers = asked !== undefined && (spokenAt === undefined || spokenAt > asked);
              if (answers) registry.answer(id, spokenAnswerOutput(text));
            }
          },
          page: pagePath,
        },
        options,
      );
      bridges.current.add(bridge);
      const close = bridge.close;
      return {
        context: bridge.context,
        onReset: bridge.onReset,
        close() {
          bridges.current.delete(bridge);
          // a question this session asked in the chat has nobody to answer it by voice now: it ends as cancelled
          // (its card says so) instead of waiting for ever
          const registry = voiceHost.current.chatTools;
          for (const id of registry.waiting()) if (voiceCallStarts.current.has(id)) registry.cancel(id);
          close();
        },
      };
    },
    [refreshTools],
  );
  // every change of the conversation: the open voice sessions' tool events (start, park, done)
  useEffect(() => {
    for (const bridge of bridges.current) bridge.observe(state.messages);
  }, [state.messages]);

  return {
    messages: state.messages,
    status: state.status,
    error: state.error,
    tools: selectTools(agent, offeredTools(pageTools, chatTools)),
    adapterStatus,
    agent,
    awaitingAnswer: state.status === "streaming" && chatTools.waiting().length > 0,
    uiCall: (part) => uiCallOf(part, ui, pageTools, chatTools.answer),
    answerServerCall: (part, approve, event) => answerServerCall(chatTools, part, approve, event),
    send,
    stop,
    retry,
    restore,
    reset,
    openVoice,
  };
}
