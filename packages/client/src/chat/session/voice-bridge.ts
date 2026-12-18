/**
 * The bridge between a voice engine and the conversation (R-VOICE-3, R-VOICE-4, R-VOICE-11): the one place that builds
 * the `VoiceContext` every engine gets (the cascade, hosted realtime, ElevenLabs Agents). It holds no React and no
 * session state of its own: the session (`useAgentSession().openVoice`) gives it a host that reads and changes the
 * conversation, runs a typed turn and runs one tool call the way a typed turn does. What it adds is the voice side:
 * both sides' transcripts as messages in order, tool cards in the current reply, the tool events an engine listens to,
 * and the end of a session that leaves the conversation in place.
 */
import type { WebAgent } from "@webmcp-agents/core/agent";
import type { Translate } from "../customize/types";
import { CANCELLED, newId, notOnPage } from "@webmcp-agents/core/internal";
import type { AgentMessage, AgentPart, AgentStreamPart, ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";
import type { VoiceContext, VoiceReply, VoiceReplyEnd, VoiceToolCall, VoiceToolEvent, VoiceTranscript } from "../voice-types";
import { allToolParts, type SessionAction } from "./reducer";
import type { RunAgentResult } from "./run-agent";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** Options for `useAgentSession().openVoice`: what the chat knows and the session does not. */
export interface OpenVoiceOptions {
  /** The language to listen and speak in (BCP 47): the chat's locale unless the app named one. */
  language: string;
  /** The chat's strings in the page's language, for the lines an engine speaks itself (`voice.*` keys). */
  translate: Translate;
  /** The microphone the person picked. Default: the system's default input. */
  deviceId?: string;
}

/** A voice session's link to the conversation: the context for the engine, and the way to let go of it. */
export interface VoiceBridge {
  /** What the engine's `start` gets. */
  readonly context: VoiceContext;
  /**
   * The voice session is over (ended, failed, or the chat closed): tool events and tool-change notices stop, a reply
   * the cascade is still running ends at the next step boundary (`reason: "aborted"`; a page tool in flight finishes
   * and its card shows its result), an open hosted reply is closed as it is. The conversation stays. Later calls on the
   * context do nothing (`callTool` answers `Error [cancelled]`, `send` ends at once). Idempotent.
   */
  close(): void;
  /**
   * Called when the conversation the session speaks for is gone: a new conversation, or a restore that rewound it. A
   * reply still being spoken belongs to it, and the contract has no way to silence an engine without ending it, so the
   * chat's voice mode ends the session (`useVoiceMode`). Returns the unsubscribe.
   */
  onReset(listener: () => void): () => void;
}

/** One cascade turn as the session runs it (`VoiceBridgeHost.sendTurn`). */
export interface VoiceTurn {
  /** Aborted by `VoiceReply.interrupt()` (barge-in) or by the bridge closing: the run's `interrupt`. */
  readonly interrupt: AbortSignal;
  /** The run started (the person's message is in the conversation). */
  onStart?(): void;
  /** A word of the reply (a top-level `text-delta`; a sub-agent's text is not spoken). */
  onDelta(delta: string): void;
  /**
   * The turn is over: the run's result, or `undefined` when it never ran (a newer voice message replaced it while it
   * waited, a restore was under way, the text was blank, the session was reset).
   */
  onEnd(result: RunAgentResult | undefined): void;
}

/** What the session gives the bridge. All of it reads or changes the one conversation the chat shows. */
export interface VoiceBridgeHost {
  /** The page's agent, if any. */
  readonly agent?: WebAgent;
  /** The conversation now (as last rendered). */
  messages(): AgentMessage[];
  /** Change the conversation. */
  dispatch(action: SessionAction): void;
  /** The tools a typed turn would offer now: the page's and the chat's, through the agent's selection, its delegates. */
  offeredTools(): ToolDescriptor[];
  /** Called on any change of the page's or the chat's tools (not yet settled). */
  subscribeTools(listener: () => void): () => void;
  /** Resolves once the page's tools have settled and been read again. */
  settleTools(): Promise<void>;
  /**
   * Run one tool call as a typed turn's `callTool` does (a chat tool, a delegate, a server name refused, a page tool
   * under the cursor with redaction), its card added to the assistant message `messageId`. Not stopped by the voice
   * session ending: only the chat's Stop, a restore, a reset or unmounting stops it.
   */
  runCall(call: { id: string; name: string; input: unknown }, messageId: string): Promise<ToolOutput>;
  /** Send `text` as the person's message, as typing does, and report the run to `turn`. */
  sendTurn(text: string, turn: VoiceTurn): void;
  /** Where the page is now, for a transcribed user message (`AgentMessage.page`). */
  page(): string | undefined;
  /**
   * The person finished saying `text` in a hosted session: a question this voice session asked (a catalog `ask_*`
   * call) that was already waiting when they started speaking (`spokenAt`, `performance.now()`) is answered with their
   * words, as a typed message answers it `cancel` (D13). A transcript of the turn that asked it (it lands late), a
   * typed run's questions and noise with no word in it answer nothing.
   */
  answerWaiting?(text: string, spokenAt?: number): void;
}

const failed = (text: string): ToolOutput => ({ content: [{ type: "text", text }], isError: true });

/** What a finished tool part answered, as a `ToolOutput` (an error or a cancellation as an `isError` result). */
export const partOutput = (part: ToolPart): ToolOutput => part.output ?? failed(part.error ?? CANCELLED);

/** The question a catalog component asks, when its input has one: what an engine says the person should answer. */
const questionOf = (part: ToolPart): string => {
  const input = part.input as { question?: unknown; title?: unknown } | null;
  return typeof input?.question === "string" ? input.question : typeof input?.title === "string" ? input.title : "";
};

/** A tool part's phase, for telling events apart. */
interface Seen {
  state: ToolPart["state"];
  prompt?: string;
}

/**
 * The tool events between two versions of the conversation (every call, a sub-agent's included): a new call
 * `start`s; one that parks on the person `park`s (`confirmable` from core's confirm gate, or a catalog question,
 * which is not); one that ends is `done` with its output. `seen` is updated in place.
 */
export function toolEventsOf(messages: readonly AgentMessage[], seen: Map<string, Seen>): VoiceToolEvent[] {
  const events: VoiceToolEvent[] = [];
  for (const part of allToolParts(messages)) {
    const before = seen.get(part.id);
    if (before && before.state === part.state && before.prompt === part.prompt) continue;
    seen.set(part.id, { state: part.state, prompt: part.prompt });
    const { id, name } = part;
    if (!before) events.push({ type: "start", id, name });
    if (part.state === "awaiting-confirmation")
      events.push({ type: "park", id, name, prompt: part.prompt ?? "", confirmable: part.confirm === true });
    else if (part.state === "awaiting-answer" && before?.state !== "awaiting-answer")
      events.push({ type: "park", id, name, prompt: questionOf(part), confirmable: false });
    else if (part.state === "done" || part.state === "error" || part.state === "cancelled")
      events.push({ type: "done", id, name, output: partOutput(part) });
  }
  return events;
}

/** The tool parts a conversation has, as already seen (calls made before a voice session report nothing new). */
const seenOf = (messages: readonly AgentMessage[]): Map<string, Seen> =>
  new Map(allToolParts(messages).map((p) => [p.id, { state: p.state, prompt: p.prompt }]));

/** One reader's push queue for the reply's words. */
function textQueue() {
  const values: string[] = [];
  let wake: (() => void) | undefined;
  let done = false;
  return {
    push(value: string) {
      if (done) return;
      values.push(value);
      wake?.();
    },
    end() {
      done = true;
      wake?.();
    },
    async *[Symbol.asyncIterator](): AsyncGenerator<string> {
      while (true) {
        if (values.length) {
          yield values.shift()!;
          continue;
        }
        if (done) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    },
  };
}

/** How a cascade turn ended, from the run's result. */
function replyEnd(result: RunAgentResult | undefined, interrupted: boolean, closed: boolean): VoiceReplyEnd {
  if (closed) return { reason: "aborted" };
  if (!result) return { reason: interrupted ? "interrupted" : "aborted" };
  if (result.interrupted) return { reason: "interrupted" };
  switch (result.reason) {
    case "error":
      return { reason: "error", ...(result.code && { code: result.code }), ...(result.error && { error: result.error }) };
    case "aborted":
      return { reason: interrupted ? "interrupted" : "aborted" };
    default:
      return { reason: result.reason };
  }
}

/**
 * The `VoiceContext` for one voice session, over the session `host`. See `VoiceBridge` for its end, and the handoff
 * note (`notes/apply/09-cascade.md`) for each member's behaviour at the edges.
 */
export function createVoiceBridge(host: VoiceBridgeHost, options: OpenVoiceOptions): ObservedVoiceBridge {
  let closed = false;

  // ---------- 1. tool events: every call's start, park and result while the session lasts ----------
  const toolListeners = new Set<(event: VoiceToolEvent) => void>();
  const seen = seenOf(host.messages());
  /** Called by the session after every change of the conversation. */
  const observe = (messages: readonly AgentMessage[]): void => {
    if (closed) return;
    for (const event of toolEventsOf(messages, seen)) {
      for (const listener of [...toolListeners]) {
        try {
          listener(event);
        } catch (err) {
          console.error("[web-agents/chat] a voice engine's onToolEvent listener threw", err);
        }
      }
    }
  };

  // ---------- 2. the tools: a notice once they changed and settled ----------
  const toolsListeners = new Set<() => void>();
  let stopWatching: (() => void) | undefined;
  const signature = (): string => JSON.stringify(host.offeredTools().map((t) => [t.name, t.description, t.inputSchema]));
  let lastSignature = "";
  let settling = false;
  let dirty = false;
  const settle = async (): Promise<void> => {
    if (settling) {
      dirty = true;
      return;
    }
    settling = true;
    try {
      do {
        dirty = false;
        await host.settleTools();
      } while (dirty && !closed);
    } finally {
      settling = false;
    }
    const now = signature();
    if (closed || now === lastSignature) return;
    lastSignature = now;
    for (const listener of [...toolsListeners]) listener();
  };

  // ---------- 3. the hosted transcript: both sides' words as messages, in order ----------
  /** The person's message of the current turn, and whether its text is settled. */
  let userId: string | undefined;
  let userFinal = false;
  /** A user message was opened since the last reply ended: the next reply answers it. */
  let userSinceReply = false;
  /** The agent's open reply (an assistant message), and whether the person's words for it are in the conversation. */
  let replyId: string | undefined;
  let replyHasUser = false;

  const dispatchPart = (part: AgentStreamPart): void => host.dispatch({ type: "part", part });
  const openReply = (): string => {
    if (replyId) return replyId;
    replyId = newId("a");
    replyHasUser = userSinceReply;
    userSinceReply = false;
    dispatchPart({ type: "message-start", messageId: replyId });
    return replyId;
  };

  const transcript: VoiceTranscript = {
    user(text, { final = false, spokenAt } = {}) {
      if (closed) return;
      const words = text.trim();
      if (final && words) host.answerWaiting?.(words, spokenAt);
      if (userId && !userFinal) {
        if (words) host.dispatch({ type: "voiceUser", id: userId, text: words });
        if (final) userFinal = true;
        return;
      }
      if (!words) return;
      userId = newId("u");
      userFinal = final;
      // transcribed late (the reply it belongs to has started): it goes before that reply
      const before = replyId && !replyHasUser ? replyId : undefined;
      if (replyId) replyHasUser = true;
      else userSinceReply = true;
      host.dispatch({ type: "voiceUser", id: userId, text: words, page: host.page(), ...(before && { before }) });
    },
    agent(delta) {
      if (closed || !delta) return;
      const messageId = openReply();
      dispatchPart({ type: "text-delta", messageId, delta });
    },
    endReply({ interrupted, error } = {}) {
      if (closed) return;
      if (replyId && interrupted) host.dispatch({ type: "interrupted", id: replyId });
      if (error) host.dispatch({ type: "voiceError", error: { message: error.message, ...(error.code && { code: error.code }) } });
      replyId = undefined;
      replyHasUser = false;
      if (userFinal) userId = undefined;
    },
  };

  // ---------- 4. tool calls from an engine whose model runs elsewhere ----------
  const callTool = async (call: VoiceToolCall): Promise<ToolOutput> => {
    if (closed) return failed("Error [cancelled]: The voice session ended before this call.");
    const id = call.id ?? newId("call");
    const messageId = openReply();
    // the agent's tool selection, now: a name not offered (gone after a navigation, outside the agent's list) runs nothing
    // right after a navigation the page's new tools may not be read yet: wait for them to settle once before refusing
    if (!host.offeredTools().some((t) => t.name === call.name)) await host.settleTools().catch(() => {});
    if (closed) return failed("Error [cancelled]: The voice session ended before this call.");
    if (!host.offeredTools().some((t) => t.name === call.name)) {
      const refused = notOnPage(call.name);
      dispatchPart({ type: "tool-call", messageId, id, name: call.name, input: call.input });
      dispatchPart({ type: "tool-error", id, error: refused });
      return failed(refused);
    }
    try {
      return await host.runCall({ id, name: call.name, input: call.input }, messageId);
    } catch (err) {
      return failed(`Error [failed]: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // ---------- 5. the cascade's turn: a typed message, its reply streamed ----------
  const turns = new Set<{ interrupt: AbortController; closed: boolean }>();
  const send = (text: string): VoiceReply => {
    const words = textQueue();
    const entry = { interrupt: new AbortController(), closed: false };
    let resolve!: (end: VoiceReplyEnd) => void;
    const done = new Promise<VoiceReplyEnd>((r) => {
      resolve = r;
    });
    let over = false;
    /** The assistant message this turn wrote, once its run ended: what a later cut marks. */
    let replyMessage: string | undefined;
    /** Mark the reply cut short (once): the person did not hear all of it, and the next request says so (R-VOICE-6). */
    let marked = false;
    const markCut = (): void => {
      if (marked || closed || !replyMessage) return;
      marked = true;
      host.dispatch({ type: "interrupted", id: replyMessage });
    };
    const finish = (end: VoiceReplyEnd): void => {
      if (over) return;
      over = true;
      turns.delete(entry);
      words.end();
      resolve(end);
    };
    const reply: VoiceReply = {
      text: words,
      done,
      interrupt() {
        if (entry.interrupt.signal.aborted) return;
        entry.interrupt.abort();
        words.end(); // the words stop at once; the run ends at its next step boundary
        // the run has already ended (a model writes faster than it is said): what was cut is the playback, so the
        // reply is marked here; a run still going marks it as it ends (below, or the session's own `interrupted`)
        if (over) markCut();
      },
    };
    if (closed) {
      finish({ reason: "aborted" });
      return reply;
    }
    if (!text.trim()) {
      finish({ reason: "stop" });
      return reply;
    }
    turns.add(entry);
    host.sendTurn(text, {
      interrupt: entry.interrupt.signal,
      onDelta: (delta) => {
        if (!entry.interrupt.signal.aborted) words.push(delta);
      },
      onEnd: (result) => {
        const last = result?.messages.at(-1);
        if (last?.role === "assistant") replyMessage = last.id;
        // cut while the run was going, but it ended on its own before the cut took effect: still cut short for the person
        if (entry.interrupt.signal.aborted && !entry.closed && !result?.interrupted && result?.reason !== "aborted") markCut();
        if (result?.interrupted) marked = true; // the session marked it
        finish(replyEnd(result, entry.interrupt.signal.aborted, entry.closed));
      },
    });
    return reply;
  };

  const context: VoiceContext = {
    language: options.language,
    ...(host.agent && { agent: host.agent }),
    get tools() {
      return host.offeredTools();
    },
    onToolsChange(listener) {
      toolsListeners.add(listener);
      if (!stopWatching && !closed) {
        lastSignature = signature();
        stopWatching = host.subscribeTools(() => void settle());
      }
      return () => {
        toolsListeners.delete(listener);
        if (toolsListeners.size === 0) {
          stopWatching?.();
          stopWatching = undefined;
        }
      };
    },
    get messages() {
      return host.messages();
    },
    callTool,
    onToolEvent(listener) {
      toolListeners.add(listener);
      return () => toolListeners.delete(listener);
    },
    send,
    transcript,
    translate: options.translate,
    ...(options.deviceId && { deviceId: options.deviceId }),
  };

  const resetListeners = new Set<() => void>();
  const bridge: ObservedVoiceBridge = {
    context,
    observe,
    onReset(listener) {
      resetListeners.add(listener);
      return () => resetListeners.delete(listener);
    },
    reset() {
      if (closed) return;
      for (const listener of [...resetListeners]) listener();
    },
    close() {
      if (closed) return;
      // a reply still running ends at its next step boundary; a page tool in flight finishes and shows its result
      for (const turn of [...turns]) {
        turn.closed = true;
        turn.interrupt.abort();
      }
      closed = true;
      resetListeners.clear();
      toolListeners.clear();
      toolsListeners.clear();
      stopWatching?.();
      stopWatching = undefined;
      replyId = undefined;
    },
  };
  return bridge;
}

/** The bridge with the hook the session calls after every change of the conversation. */
export type ObservedVoiceBridge = VoiceBridge & {
  observe(messages: readonly AgentMessage[]): void;
  /** The session's conversation was reset or rewound: tells `onReset` listeners. */
  reset(): void;
};
