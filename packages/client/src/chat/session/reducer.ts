/**
 * The conversation as plain data: messages, whether a run is streaming, and
 * the last error. Pure, so it's tested in Node; the hook feeds it adapter
 * stream parts and core agent events.
 */
import { en } from "../customize/en";
import type { ChatErrorCode } from "../customize/types";
import { isCancelled, LIMITS } from "@webmcp-agents/core/internal";
import type { AgentMessage, AgentPart, AgentStreamPart, QuoteInput, QuotePart, ToolCallState } from "@webmcp-agents/core/internal";

/** An assistant message the person cut short (voice barge-in): `interrupted` rides on the stored message. */
type MaybeInterrupted = AgentMessage & { interrupted?: true };

/** The last run's failure, with a code the widget can explain (offline, rate limited…). */
export interface SessionError {
  /** What the adapter said, in English (or the adapter's own words): for logs and callers that are not the UI. */
  message: string;
  /** Which failure, as a catalog code: the chat shows `errors[code]` (none reads as `unknown`). */
  code?: ChatErrorCode;
  /** The server's explanation under the catalog's text, development only (see the error part's `detail`). */
  detail?: string;
}

/** A conversation: its messages, whether a run is streaming, and the last error. */
export interface SessionState {
  messages: AgentMessage[];
  status: "idle" | "streaming" | "error";
  error?: SessionError;
}

/** What can happen to a session. */
export type SessionAction =
  /**
   * `page`: the path the person sent it from (see `AgentMessage.page`). `quotes`: passages the person quoted, in the
   * order they were added; they go before the text part.
   */
  | { type: "send"; id: string; text: string; page?: string; quotes?: readonly QuoteInput[] }
  /** A run is over (answered, stopped or failed): the path the page is on now goes on its last message. */
  | { type: "ended"; page?: string }
  /** `within`: the id of the `delegate_to_*` call whose sub-agent run this part belongs to (rendered nested). */
  | { type: "part"; part: AgentStreamPart; within?: string }
  /**
   * A running call changed phase: from core's agent events (`park` / `start`, matched by tool name: calls run one at
   * a time), or from the session for a call the chat answers (`awaiting-answer`, matched by `id`). With `id`, only
   * that call changes.
   */
  | {
      type: "toolPhase";
      name: string;
      id?: string;
      state: "running" | "awaiting-confirmation" | "awaiting-answer";
      prompt?: string;
      /** With `awaiting-confirmation`: core's confirm gate parked it, so the chat may show Confirm and Decline. */
      confirm?: true;
    }
  /** The done call `id` was confirm-gated or destructive: the chat never restores to before it (`canRestoreTo`). */
  | { type: "committed"; id: string }
  /**
   * Voice mode: the person's words, as a voice engine whose model runs elsewhere transcribed them (`VoiceTranscript.user`).
   * A new `id` opens a user message (before the message `before` when given: a transcription that arrived after the
   * reply it belongs to had started); a known `id` has its text replaced. Never changes `status`.
   */
  | { type: "voiceUser"; id: string; text: string; page?: string; before?: string }
  /** The assistant message `id` was cut short by the person (barge-in): kept as it is, marked so the model is told. */
  | { type: "interrupted"; id: string }
  /**
   * A voice engine's reply failed (`VoiceTranscript.endReply({ error })`): shown as the session's error. Unlike an
   * `error` part it cancels nothing: a page tool the session started still finishes and shows its result.
   */
  | { type: "voiceError"; error: SessionError }
  | { type: "stop" }
  /** Run again from the interrupted turn's last finished tool call (see `resumable`); what came after it goes. */
  | { type: "retry" }
  /** Drop the user message `beforeId` and everything after it (chat restore). */
  | { type: "restore"; beforeId: string }
  | { type: "reset" };

/** An empty conversation. */
export const initialSession: SessionState = { messages: [], status: "idle" };

type ToolPart = Extract<AgentPart, { type: "tool" }>;
/** Calls not finished yet: Stop, a reload and an error cancel them. */
const OPEN: readonly ToolCallState[] = ["running", "awaiting-confirmation", "awaiting-answer"];

/** Every tool part, nested sub-agent runs included, in document order. */
export function allToolParts(messages: readonly AgentMessage[]): ToolPart[] {
  const out: ToolPart[] = [];
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type !== "tool") continue;
      out.push(p);
      if (p.agent) out.push(...allToolParts(p.agent.messages));
    }
  }
  return out;
}

/**
 * Whether the chat can restore to before the user message `messageId`: something comes after it, and nothing from it
 * on is a confirmed action (a `committed` call: an order placed, a flight booked). Once the person confirmed something
 * irreversible, no turn before it can be rewound. The chat UI and `session.restore` both ask this.
 */
export function canRestoreTo(messages: readonly AgentMessage[], messageId: string): boolean {
  const idx = messages.findIndex((m) => m.id === messageId && m.role === "user");
  if (idx === -1 || idx === messages.length - 1) return false;
  return !allToolParts(messages.slice(idx)).some((p) => p.state === "done" && p.committed);
}

/** Replace the tool part(s) matching `match` in every message, nested sub-agent runs included. */
function updateTools(messages: AgentMessage[], match: (p: ToolPart) => boolean, patch: (p: ToolPart) => Partial<ToolPart>): AgentMessage[] {
  let changed = false;
  const next = messages.map((m) => {
    const parts = m.parts.map((p) => {
      if (p.type !== "tool") return p;
      let out: ToolPart = p;
      if (p.agent) {
        const nested = updateTools(p.agent.messages, match, patch);
        if (nested !== p.agent.messages) out = { ...out, agent: { ...p.agent, messages: nested } };
      }
      if (match(p)) out = { ...out, ...patch(p) };
      return out;
    });
    if (parts.every((p, i) => p === m.parts[i])) return m;
    changed = true;
    return { ...m, parts };
  });
  return changed ? next : messages;
}

function updateMessage(messages: AgentMessage[], id: string, update: (parts: AgentPart[]) => AgentPart[]): AgentMessage[] {
  return messages.map((m) => (m.id === id ? { ...m, parts: update(m.parts) } : m));
}

const cancelOpen = (messages: AgentMessage[]): AgentMessage[] =>
  updateTools(
    messages,
    (p) => OPEN.includes(p.state),
    () => ({ state: "cancelled", prompt: undefined, confirm: undefined }),
  );

/**
 * What Retry sends: the conversation through the last tool call that finished in the interrupted turn, so the agent
 * picks up from there instead of redoing it (adding to the cart twice). What came after (unfinished calls, a reply cut
 * short) goes; with nothing finished, the turn restarts from the user's message.
 */
export function resumable(messages: AgentMessage[]): AgentMessage[] {
  const user = messages.findLastIndex((m) => m.role === "user");
  if (user === -1) return messages;
  const finished = (p: AgentPart): boolean => p.type === "tool" && (p.state === "done" || p.state === "error");
  // a call the failure cut short isn't the user's Stop: drop it rather than tell the model "Cancelled by the user"
  const keep = (parts: AgentPart[]): AgentPart[] => parts.filter((p) => p.type !== "tool" || finished(p));
  for (let i = messages.length - 1; i > user; i--) {
    const m = messages[i]!;
    const last = m.parts.findLastIndex(finished);
    if (last === -1) continue;
    const turn = [...messages.slice(user + 1, i), { ...m, parts: m.parts.slice(0, last + 1) }];
    return [...messages.slice(0, user + 1), ...turn.map((t) => ({ ...t, parts: keep(t.parts) }))];
  }
  return messages.slice(0, user + 1);
}

function applyPart(state: SessionState, part: AgentStreamPart): SessionState {
  const { messages } = state;
  switch (part.type) {
    case "message-start":
      return { ...state, messages: [...messages, { id: part.messageId, role: "assistant", parts: [] }] };
    case "text-delta":
      return {
        ...state,
        messages: updateMessage(messages, part.messageId, (parts) => {
          const last = parts.at(-1);
          return last?.type === "text"
            ? [...parts.slice(0, -1), { ...last, text: last.text + part.delta }]
            : [...parts, { type: "text", text: part.delta }];
        }),
      };
    // A streamed thought is a reasoning part from its start, growing with each delta; its end replaces it with the
    // whole text and the signature. Nothing here is kept apart from the parts (a sub-agent's messages are rebuilt from
    // its tool part on every action), so the streaming thought is the message's last reasoning part: providers end one
    // thought before they start the next.
    case "reasoning-start":
      return {
        ...state,
        messages: updateMessage(messages, part.messageId, (parts) => [...parts, { type: "reasoning", text: "" }]),
      };
    case "reasoning-delta":
      return {
        ...state,
        messages: updateMessage(messages, part.messageId, (parts) => {
          const at = parts.findLastIndex((p) => p.type === "reasoning");
          const open = parts[at];
          if (open?.type !== "reasoning") return [...parts, { type: "reasoning", text: part.delta }];
          return parts.with(at, { ...open, text: open.text + part.delta });
        }),
      };
    case "reasoning":
      return {
        ...state,
        messages: updateMessage(messages, part.messageId, (parts) => {
          const done: AgentPart = { type: "reasoning", text: part.text, providerMetadata: part.providerMetadata };
          const at = part.id === undefined ? -1 : parts.findLastIndex((p) => p.type === "reasoning");
          return at === -1 ? [...parts, done] : parts.with(at, done);
        }),
      };
    case "tool-call":
      return {
        ...state,
        messages: updateMessage(messages, part.messageId, (parts) => [
          ...parts,
          {
            type: "tool",
            id: part.id,
            name: part.name,
            input: part.input,
            state: "running",
            // where it runs, and a server call's sealed input: kept, so later requests carry them back (D10, D12)
            ...(part.runsOn && { runsOn: part.runsOn }),
            ...(part.serverConfirm && { serverConfirm: true as const, sealedInput: part.sealedInput }),
          },
        ]),
      };
    case "tool-result":
      return {
        ...state,
        messages: updateTools(
          messages,
          (p) => p.id === part.id,
          () => {
            // An adapter that hands a cancelled call's output back as a result (rather than as `tool-error`, as the
            // cloud adapter does): the card still says the person declined or moved on, not that it ran.
            const error = part.output.isError ? part.output.content.map((c) => (c.type === "text" ? c.text : "")).join("\n") : "";
            return isCancelled(error)
              ? { state: "cancelled", error, prompt: undefined, confirm: undefined }
              : { state: "done", output: part.output, prompt: undefined, confirm: undefined, ...(part.sealed && { sealed: part.sealed }) };
          },
        ),
      };
    case "tool-error":
      return {
        ...state,
        messages: updateTools(
          messages,
          (p) => p.id === part.id,
          () => ({ state: isCancelled(part.error) ? "cancelled" : "error", error: part.error, prompt: undefined, confirm: undefined }),
        ),
      };
    case "step-start":
    case "step-finish":
      return state;
    case "finish":
      // the step limit cut the turn short: said, with Retry to let it go on (0.4.0 stopped without a word)
      if (part.reason === "max-steps") return { ...state, status: "error", error: { message: en.errors.max_steps, code: "max_steps" } };
      return { ...state, status: "idle", messages: part.reason === "aborted" ? cancelOpen(messages) : messages };
    case "error":
      return {
        ...state,
        status: "error",
        error: { message: part.error, code: part.code, ...(part.detail && { detail: part.detail }) },
        messages: cancelOpen(messages),
      };
  }
}

/**
 * Apply a sub-agent's stream part to the nested run of the delegate call `within`: the same state machine on the
 * call's own messages. A nested `finish` or `error` ends only the nested run; the parent's status stays as is.
 */
function applyWithin(state: SessionState, within: string, part: AgentStreamPart): SessionState {
  const target = allToolParts(state.messages).find((p) => p.id === within);
  if (!target) return state;
  const agentId = target.agent?.id ?? target.name.replace(/^delegate_to_/, "");
  const nested = applyPart({ messages: target.agent?.messages ?? [], status: "streaming" }, part).messages;
  return {
    ...state,
    messages: updateTools(
      state.messages,
      (p) => p.id === within,
      () => ({ agent: { id: agentId, messages: nested } }),
    ),
  };
}

/** A quote's own fields only (a caller's object may carry more, e.g. a `type` or an id of its own). */
const quoteFields = (q: QuoteInput): QuoteInput => ({
  text: q.text,
  ...(q.shortened && { shortened: true as const }),
  ...(q.source && { source: { path: q.source.path } }),
});

/**
 * Quotes as a message may carry them (`LIMITS`): empty ones dropped, at most `LIMITS.quotes`, each cut to
 * `LIMITS.quote` characters and then marked `shortened`, so a request never fails the server's limits.
 */
function capQuotes(quotes: readonly QuoteInput[] | undefined): QuoteInput[] {
  return (quotes ?? [])
    .filter((q) => typeof q?.text === "string" && q.text.trim() !== "")
    .slice(0, LIMITS.quotes)
    .map((q) => {
      const fields = quoteFields(q);
      return fields.text.length > LIMITS.quote ? { ...fields, text: fields.text.slice(0, LIMITS.quote), shortened: true } : fields;
    });
}

/**
 * A message the person sent from `page` (see `AgentMessage.page`): what `send` adds, and what the session runs. Its
 * quotes (capped, see `capQuotes`) come first, in the order given, then the text part.
 */
export const userMessage = (id: string, text: string, page?: string, quotes?: readonly QuoteInput[]): AgentMessage => ({
  id,
  role: "user",
  parts: [...capQuotes(quotes).map((q): QuotePart => ({ type: "quote", ...q })), { type: "text", text }],
  ...(page && { page }),
});

/** The session state machine: stream parts, tool phases from the agent cursor, stop, retry, reset. */
export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "send":
      return {
        status: "streaming",
        messages: [...state.messages, userMessage(action.id, action.text, action.page, action.quotes)],
      };
    case "ended": {
      const last = state.messages.at(-1);
      if (!action.page || last?.role !== "assistant" || last.page === action.page) return state;
      return { ...state, messages: [...state.messages.slice(0, -1), { ...last, page: action.page }] };
    }
    case "part":
      return action.within ? applyWithin(state, action.within, action.part) : applyPart(state, action.part);
    case "toolPhase": {
      // that call, or the newest open call of that tool (a sub-agent's nested calls included)
      const open = allToolParts(state.messages).filter(
        (p) => (action.id === undefined ? p.name === action.name : p.id === action.id) && OPEN.includes(p.state),
      );
      const target = open.at(-1);
      const confirm = action.state === "awaiting-confirmation" ? action.confirm : undefined;
      if (!target || (target.state === action.state && target.prompt === action.prompt && target.confirm === confirm)) return state;
      return {
        ...state,
        messages: updateTools(
          state.messages,
          (p) => p === target,
          () => ({ state: action.state, prompt: action.prompt, confirm }),
        ),
      };
    }
    case "committed": {
      const messages = updateTools(
        state.messages,
        (p) => p.id === action.id && p.state === "done" && !p.committed,
        () => ({ committed: true }),
      );
      return messages === state.messages ? state : { ...state, messages };
    }
    case "voiceUser": {
      const at = state.messages.findIndex((m) => m.id === action.id);
      if (at !== -1) {
        const current = state.messages[at]!;
        const parts = current.parts.filter((p) => p.type !== "text");
        if (current.parts.some((p) => p.type === "text" && p.text === action.text)) return state;
        const next = [...state.messages];
        next[at] = { ...current, parts: [...parts, { type: "text", text: action.text }] };
        return { ...state, messages: next };
      }
      const message = userMessage(action.id, action.text, action.page);
      // a new spoken turn: an earlier voice error is behind it (the banner would stay for the rest of the session)
      const cleared = state.status === "error" ? { status: "idle" as const, error: undefined } : {};
      const before = action.before === undefined ? -1 : state.messages.findIndex((m) => m.id === action.before);
      const messages =
        before === -1 ? [...state.messages, message] : [...state.messages.slice(0, before), message, ...state.messages.slice(before)];
      return { ...state, ...cleared, messages };
    }
    case "interrupted": {
      let changed = false;
      const messages = state.messages.map((m) => {
        if (m.id !== action.id || m.role !== "assistant" || (m as MaybeInterrupted).interrupted) return m;
        changed = true;
        return { ...m, interrupted: true } as MaybeInterrupted;
      });
      return changed ? { ...state, messages } : state;
    }
    case "voiceError":
      return { ...state, status: "error", error: action.error };
    case "stop":
      return { ...state, status: "idle", messages: cancelOpen(state.messages) };
    case "retry":
      if (!state.messages.some((m) => m.role === "user")) return state;
      return { status: "streaming", messages: resumable(state.messages) };
    case "restore": {
      const idx = state.messages.findIndex((m) => m.id === action.beforeId && m.role === "user");
      if (idx === -1) return state;
      return { messages: state.messages.slice(0, idx), status: "idle", error: undefined };
    }
    case "reset":
      return initialSession;
  }
}
