/**
 * The model ↔ tool loop of one run, without React: the adapter runs the model, the page's tools run through
 * `callModelContextTool` (cursor and all), `delegate_to_<id>` calls run the sub-agent's own loop on the same
 * adapter, right here, and the chat's own tools (`chatTools`, see ./chat-tools) are answered by the chat.
 * `useAgentSession` (and so `useAgentChat` and `<AgentChat>`), `useWebAgent` and `agent.invoke` all run through
 * `runAgent`: there is one implementation.
 *
 * Browser only: `agent.invoke` loads this module with a dynamic `import()`, so the agent definition stays plain data
 * a server can import.
 */
import { onAgentEvent, UI_HOST_ATTR } from "@webmcp-agents/core";
import { getRedactor } from "@webmcp-agents/core/redact";
import { currentAgentServer, defaultAgentServer } from "@webmcp-agents/core/agent-server";
import { getDefaultAdapter } from "../adapter/cloud";
import { warnEarlierAgentForms } from "../agent-deprecations";
import { hideFromModel } from "../redact";
import {
  DELEGATE_PREFIX,
  isDelegateTool,
  selectTools,
  type WebAgent,
  type WebAgentInvokeOptions,
  type WebAgentResult,
  type WebAgentStep,
} from "../agent";
import { en } from "../customize/en";
import { chatErrorCode } from "../customize/errors";
import type { ChatErrorCode } from "../customize/types";
import { CANCELLED, newId, notOnPage, SERVER_TOOL_NAMES } from "../shared";
import { callModelContextTool, listToolDescriptors } from "../tools";
import type { AgentAdapter, AgentMessage, AgentPart, AgentRunRequest, AgentStreamPart, ToolDescriptor, ToolOutput } from "../types";
import { type ChatTool, type ChatToolRegistry, offeredTools, resolveChatTool, waitForAnswer } from "./chat-tools";
import { type SessionState, sessionReducer } from "./reducer";
import { newRunRef, runId } from "./run-events";
import { serverChatAdapter } from "./server-chat-adapter";
import { RunTracker } from "./run-tracker";
import { askServerConfirm } from "./server-confirm";

/** Options for `runAgent`. */
export interface RunAgentOptions {
  /** Runs the model. */
  adapter: AgentAdapter;
  /** The agent (`defineWebAgent`): its tool subset, instructions and sub-agents. Default: every page tool. */
  agent?: WebAgent;
  /** The conversation so far, ending with the new user message. */
  messages: AgentMessage[];
  /** Stops the run: the adapter, the tool in flight and any nested run. */
  signal: AbortSignal;
  /**
   * Every stream part, in order. `within`: the id of the `delegate_to_*` call whose sub-agent run the part belongs to.
   * Not called once `signal` aborted.
   */
  onPart?(part: AgentStreamPart, within?: string): void;
  /** Called whenever a tool call starts, parks on a confirmation, or ends; with every call so far. */
  onStep?(step: WebAgentStep, steps: readonly WebAgentStep[]): void;
  /** Called after every change (a streamed word, a tool call's state) with the run so far: for live UI. */
  onChange?(progress: WebAgentResult): void;
  /**
   * Read the page's tools now. Called before the run and after each tool call (once the page settled). Default: the
   * tools `document.modelContext` lists. A session passes its own, which also updates what it shows.
   */
  listTools?(): Promise<ToolDescriptor[]>;
  /**
   * Tools the chat answers itself (a catalog component…): offered after the page's tools and before the agent's
   * `tools` filter, and resolved before page tools (a reserved one always; another only while no page tool has its
   * name). A call to one runs its `call`, never core: no cursor, no page-tool timeout. Default: none.
   */
  chatTools?: ChatToolRegistry;
  /**
   * A call changed phase without a stream part: `awaiting-answer` when a chat tool starts waiting for the person
   * (`ChatToolContext.waitForAnswer`). A session dispatches it as a `toolPhase` action with the call's `id`. Not
   * called once `signal` aborted.
   */
  onToolPhase?(phase: { id: string; name: string; state: "awaiting-answer" }): void;
  /**
   * End the run early but cleanly (D13): when it aborts, every chat tool call waiting for an answer is cancelled
   * (each answers its `cancelled` result, which the history records), and the run ends right after that result,
   * without asking the model again (`reason: "stop"`). What a session does when the person sends a message, or
   * presses Stop, while a question waits. Default: none.
   */
  wrapUp?: AbortSignal;
  /**
   * Barge-in (R-VOICE-6): end the run at the next step boundary. When it aborts, the model stops streaming at once
   * (nothing more is generated), a page tool already running finishes and its result is reported, calls of that step
   * that had not started end cancelled, and a chat tool waiting for an answer is cancelled. The run then ends with
   * `reason: "stop"` and `interrupted: true`; the session marks its reply cut short, so the next request tells the
   * model (`withInterruptions`). Voice mode's `VoiceReply.interrupt()`. Default: none.
   */
  interrupt?: AbortSignal;
  /**
   * The conversation this run belongs to, for run events and the ids sent to the server (`onAgentRun`, `trace`). A
   * session passes the same id for every turn of one chat. Default: a new id, so the run is a conversation of its own.
   *
   * @experimental
   */
  conversation?: string;
}

/** How a run ended: the conversation, and why it stopped. */
export interface RunAgentResult extends WebAgentResult {
  reason: "stop" | "max-steps" | "aborted" | "error";
  /** The error's text, when `reason` is "error". */
  error?: string;
  /** The error's code (offline, rate limited…; `run_failed` when the adapter threw, `unknown` when it gave none). */
  code?: ChatErrorCode;
  /** The server's explanation of the error, development only (see the error part's `detail`). */
  detail?: string;
  /** `interrupt` ended the run early (its reply is cut short). */
  interrupted?: true;
}

/** Busy regions that outlasted a whole wait: always busy, not loading a route (see `toolsSettled`). */
const lingering = new WeakSet<Element>();

/** The parts of the page that say they are still loading (`aria-busy`: a Suspense fallback, a skeleton), outside the library UIs. */
function busyRegions(): Element[] {
  return [...document.querySelectorAll('[aria-busy="true"]')].filter((el) => !lingering.has(el) && !el.closest(`[${UI_HOST_ATTR}]`));
}

/**
 * Resolve once the page's tools have stopped changing: no `toolchange` for `quiet` ms and nothing on the page
 * `aria-busy` meanwhile, or after `max` ms. A route that streams (a Suspense boundary) can mount its components, and
 * register their tools, well after the URL changed and the first tools moved: its loading state keeps the wait open,
 * and the quiet time counts from when it ends, since the tools register right after. A region still busy when a wait
 * gives up (a live feed, a spinner that never stops) is ignored from then on, or it would hold every step to `max`.
 */
export function toolsSettled(quiet = 150, max = 1500): Promise<void> {
  const mc = typeof document === "undefined" ? undefined : document.modelContext;
  if (!mc) return Promise.resolve();
  return new Promise((resolve) => {
    const started = Date.now();
    let last = started;
    const onChange = (): void => {
      last = Date.now();
    };
    const check = (): void => {
      const now = Date.now();
      const busy = busyRegions();
      if (busy.length) last = now;
      if (now - started >= max) for (const el of busy) lingering.add(el);
      if (now - last >= quiet || now - started >= max) {
        mc.removeEventListener("toolchange", onChange);
        resolve();
      } else setTimeout(check, 25);
    };
    mc.addEventListener("toolchange", onChange);
    setTimeout(check, 25);
  });
}

const text = (t: string): ToolOutput => ({ content: [{ type: "text", text: t }] });
const failed = (t: string): ToolOutput => ({ content: [{ type: "text", text: t }], isError: true });

/** The text of every assistant message in `messages`, joined: an agent's answer. */
export const answerText = (messages: readonly AgentMessage[]): string =>
  messages
    .filter((m) => m.role === "assistant")
    .flatMap((m) => m.parts)
    .map((p) => (p.type === "text" ? p.text : ""))
    .filter((x) => x.trim())
    .join("\n\n")
    .trim();

/**
 * Where the page is, as `AgentMessage.page` holds it: path, query and hash (a search kept in the URL, a hash router),
 * capped at 300 characters.
 */
export const pagePath = (): string | undefined =>
  typeof location === "undefined" ? undefined : (location.pathname + location.search + location.hash).slice(0, 300);

/**
 * The history the model sees: a user message sent from another page than the one the previous turn left (where its
 * run ended, or where an unanswered message was sent from: the person navigated themself between turns) starts with a one-line note saying so, or the model reads "that item" against
 * what the last turn found. Only the sent copy changes; a conversation where nothing moved goes out as is, and the
 * note stays on that message in later requests, so the prompt prefix (and its cache) is stable.
 */
export function withPageMoves(messages: AgentMessage[]): AgentMessage[] {
  let moved = false;
  const out = messages.map((m, i) => {
    const before = messages[i - 1];
    if (m.role !== "user" || !m.page || !before?.page || before.page === m.page) return m;
    moved = true;
    // the model reads it: credentials and sensitive parameters go, a search it needs stays (design §8.3 row 6)
    const url = (page: string): string => getRedactor().url(page, { for: "model" });
    const note = `(Since your last reply the user went from the page ${JSON.stringify(url(before.page))} to ${JSON.stringify(url(m.page))} on their own. This message is about the page they are on now; earlier results may no longer apply.)`;
    return { ...m, parts: [{ type: "text" as const, text: note }, ...m.parts] };
  });
  return moved ? out : messages;
}

/** An assistant message the person cut short (a voice barge-in, a voice turn that ended a typed run). */
export type MaybeInterrupted = AgentMessage & { interrupted?: true };

/** The line the model reads before the person's next message when its previous reply was cut short. */
export const INTERRUPTED_NOTE =
  "(The user interrupted your previous reply before it finished, so they did not hear or see all of it. Don't assume they know what came after the point where it stops.)";

/**
 * The history the model sees, marked where the person cut a reply short (R-VOICE-6): a user message that follows an
 * assistant message marked `interrupted` starts with `INTERRUPTED_NOTE`. Like `withPageMoves`, only the sent copy
 * changes, and the note is the same in every later request, so the prompt prefix (and its cache) stays stable.
 */
export function withInterruptions(messages: AgentMessage[]): AgentMessage[] {
  let marked = false;
  let cut = false;
  const out = messages.map((m) => {
    if (m.role === "assistant") {
      if ((m as MaybeInterrupted).interrupted) cut = true;
      return m;
    }
    if (!cut) return m;
    cut = false;
    marked = true;
    return { ...m, parts: [{ type: "text" as const, text: INTERRUPTED_NOTE }, ...m.parts] };
  });
  return marked ? out : messages;
}

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** Every tool call in `messages` as a step, nested sub-agent runs included (each with the sub-agent's id). */
export function stepsOf(messages: readonly AgentMessage[], agent?: string): WebAgentStep[] {
  const out: WebAgentStep[] = [];
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type !== "tool") continue;
      out.push(stepOf(p, agent));
      if (p.agent) out.push(...stepsOf(p.agent.messages, p.agent.id));
    }
  }
  return out;
}

const stepOf = (p: ToolPart, agent: string | undefined): WebAgentStep => ({
  id: p.id,
  tool: p.name,
  input: p.input,
  state: p.state,
  ...(p.output && { output: p.output }),
  ...(p.error !== undefined && { error: p.error }),
  ...(p.prompt !== undefined && { prompt: p.prompt }),
  ...(p.confirm && { confirm: true as const }),
  ...(agent && { agent }),
});

const notedSkipped = new Set<string>();

/**
 * On-device (R-STOOL-7): an adapter with no server in the loop cannot run server tools, so the ids an agent lists that
 * nothing here offers are skipped. Said once per agent, naming them: they are server tools, or page tools not on this
 * page right now (the browser cannot tell the two apart).
 */
function noteSkippedServerTools(agent: WebAgent | undefined, offered: readonly ToolDescriptor[]): void {
  if (!agent || !Array.isArray(agent.tools) || notedSkipped.has(agent.id)) return;
  const here = new Set(offered.map((t) => t.name));
  const skipped = agent.tools.filter((id) => !here.has(id) && !isDelegateTool(id));
  if (!skipped.length) return;
  notedSkipped.add(agent.id);
  console.info(
    `[web-agents/chat] Agent "${agent.id}" runs on-device, with no server in the loop: its server tools are skipped (${skipped.map((id) => `"${id}"`).join(", ")} are not on this page).`,
  );
}

/**
 * Run `agent` on the conversation `messages` with `adapter` until it answers, fails or is stopped. Never rejects:
 * a failure is `reason: "error"` (and an `error` part through `onPart`).
 */
export async function runAgent({
  adapter,
  agent,
  messages,
  signal,
  onPart,
  onStep,
  onChange,
  listTools,
  chatTools,
  onToolPhase,
  wrapUp,
  interrupt,
  conversation = runId("conversation"),
}: RunAgentOptions): Promise<RunAgentResult> {
  if (agent) warnEarlierAgentForms([agent]);
  /** The page's tools, as last listed. */
  let tools: ToolDescriptor[] = [];
  /** What one agent is offered: the page's tools and the chat's (`offeredTools`), through the agent's filter. */
  const toolsFor = (def: WebAgent | undefined): ToolDescriptor[] => selectTools(def, offeredTools(tools, chatTools));

  // ---------- run events: one tracker per run, a sub-agent's nested in `live` while it runs ----------
  const root = new RunTracker(newRunRef(conversation), () => toolsFor(agent).length);
  const live: RunTracker[] = [root];
  root.start(adapter.id, agent?.id);
  // stopped: the innermost run first (its call cancelled, its run-finish), out to this one; nothing is emitted after
  const onAbort = (): void => {
    for (const t of [...live].reverse()) t.abort();
  };
  if (signal.aborted) onAbort();
  else signal.addEventListener("abort", onAbort, { once: true });
  let out: RunAgentResult | undefined;
  try {
    out = await run();
    return out;
  } finally {
    signal.removeEventListener("abort", onAbort);
    // a run that threw past its own handling still ends with its run-finish
    root.finish(out?.reason ?? "error", out ? out.code : "run_failed");
  }

  async function run(): Promise<RunAgentResult> {
    const refresh = async (): Promise<void> => {
      tools = await (listTools ?? listToolDescriptors)().catch(() => tools);
    };

    // ---------- our own copy of the conversation: the result, and the steps ----------
    let state: SessionState = { messages, status: "streaming" };
    let steps: WebAgentStep[] = [];
    const update = (next: SessionState): void => {
      if (next === state) return;
      state = next;
      if (!onStep && !onChange) return;
      const own = state.messages.slice(messages.length);
      const now = stepsOf(own);
      for (const step of now) {
        const before = steps.find((s) => s.id === step.id);
        if (!before || before.state !== step.state || before.prompt !== step.prompt) onStep?.(step, now);
      }
      steps = now;
      onChange?.({ text: answerText(own), steps: now, messages: state.messages });
    };
    // ---------- wrap-up (D13): the adapter runs on its own signal, aborted once a cancelled question is recorded ----------
    const adapterCtrl = new AbortController();
    const relay = (): void => adapterCtrl.abort(signal.reason);
    if (signal.aborted) relay();
    else signal.addEventListener("abort", relay, { once: true });
    let wrapping = false;
    const onWrapUp = (): void => {
      if (wrapping || signal.aborted) return;
      wrapping = true;
      // each waiting call answers its `cancelled` result; with none waiting there is no result to end on: end now
      if (!chatTools || chatTools.cancel().length === 0) adapterCtrl.abort();
    };
    if (wrapUp?.aborted) onWrapUp();
    else wrapUp?.addEventListener("abort", onWrapUp, { once: true });
    // ---------- barge-in (R-VOICE-6): the model stops now; a page tool in flight runs on `signal` and finishes ----------
    let interrupted = false;
    const onInterrupt = (): void => {
      if (interrupted || signal.aborted) return;
      interrupted = true;
      // a question in the chat would wait on `signal` forever: it answers its `cancelled` result
      chatTools?.cancel();
      adapterCtrl.abort();
    };
    if (interrupt?.aborted) onInterrupt();
    else interrupt?.addEventListener("abort", onInterrupt, { once: true });

    const report = (part: AgentStreamPart, within?: string): void => {
      if (signal.aborted) return; // stopped (or superseded): what is still in flight is no one's business
      update(sessionReducer(state, { type: "part", part, within }));
      onPart?.(part, within);
      // the cancelled answer is in the history: stop before the adapter asks the model again
      if (wrapping && (part.type === "tool-result" || part.type === "tool-error")) adapterCtrl.abort();
    };
    // The page's tools change while the model thinks too (the person navigates): keep the list current.
    const mc = typeof document === "undefined" ? undefined : document.modelContext;
    const onToolChange = (): void => void refresh();
    mc?.addEventListener("toolchange", onToolChange);
    // A tool parked on the person's click: the visual layer says so (and that it runs again after the click).
    // Core's events are keyed by tool name; calls run one at a time, so they belong to the one page call in flight
    // (the innermost run's, while a sub-agent runs).
    const owner = (tool?: string): RunTracker | undefined =>
      live.findLast((t) => t.inPageCall() && (tool === undefined || t.inFlight(tool) !== undefined));
    const off = onAgentEvent((e) => {
      if (signal.aborted) return;
      if (e.type === "park") {
        owner(e.tool)?.park(e.prompt);
        update(
          sessionReducer(state, { type: "toolPhase", name: e.tool, state: "awaiting-confirmation", prompt: e.prompt, confirm: e.confirm }),
        );
      } else if (e.type === "start") {
        owner(e.tool)?.unpark();
        update(sessionReducer(state, { type: "toolPhase", name: e.tool, state: "running" }));
      } else if (e.type === "yield") owner()?.yielded(e.reason);
    });

    const result = (reason: RunAgentResult["reason"], error?: Extract<AgentStreamPart, { type: "error" }>): RunAgentResult => {
      const own = state.messages.slice(messages.length);
      return {
        text: answerText(own),
        steps: stepsOf(own),
        messages: state.messages,
        reason,
        ...(error && { error: error.error, code: chatErrorCode(error.code), ...(error.detail && { detail: error.detail }) }),
        ...(reason === "aborted" && { code: "aborted" as const }),
        ...(interrupted && reason !== "aborted" && { interrupted: true as const }),
      };
    };

    try {
      // The page may still be rendering (a route the person just opened): start from its settled tools.
      await toolsSettled(100);
      await refresh();
      if (signal.aborted) return result("aborted");
      if (!adapter.serverTools) noteSkippedServerTools(agent, toolsFor(agent));

      /**
       * The request one agent sees: its tools (read fresh each step), its definition, and a `callTool` that answers
       * the chat's own tools here, runs `delegate_to_*` tools as nested runs of the sub-agent, and page tools under
       * the cursor, in that order.
       */
      const makeRequest = (history: AgentMessage[], def: WebAgent | undefined, tracker: RunTracker): AgentRunRequest => ({
        messages: history,
        get tools() {
          return toolsFor(def);
        },
        // aborts with `signal`, and on a wrap-up once the cancelled answer is recorded
        signal: adapterCtrl.signal,
        agent: def,
        ref: tracker.ref,
        callTool: async (call) => {
          tracker.toolStart(call);
          // ---------- 0. a server call waiting for the person's Confirm in the chat (D12) ----------
          if (call.serverConfirm) {
            const answer = await askServerConfirm(chatTools, call, signal, () => {
              if (signal.aborted) return;
              update(sessionReducer(state, { type: "toolPhase", name: call.name, id: call.id, state: "awaiting-answer" }));
              onToolPhase?.({ id: call.id, name: call.name, state: "awaiting-answer" });
            });
            tracker.toolFinish(answer, signal.aborted);
            return answer;
          }
          // a server call the server did not answer: nothing on the page can
          if (call.runsOn === "server") {
            const refused = failed(notOnPage(call.name));
            tracker.toolFinish(refused, signal.aborted);
            return refused;
          }
          // ---------- 1. a tool the chat answers (resolved before page tools: D3, D12) ----------
          const own = resolveChatTool(call.name, tools, chatTools);
          if (own && chatTools) {
            const answered = await answerChatTool(own, chatTools, call);
            tracker.toolFinish(answered, signal.aborted);
            return answered;
          }
          // ---------- 2. a sub-agent ----------
          const sub = isDelegateTool(call.name) ? def?.agents.find((a) => a.id === call.name.slice(DELEGATE_PREFIX.length)) : undefined;
          if (sub) {
            const delegated = await runDelegate(sub, call, tracker);
            tracker.toolFinish(delegated, signal.aborted);
            return delegated;
          }
          // ---------- 3. a name the server answers: never a page tool of that name ----------
          if (SERVER_TOOL_NAMES.includes(call.name)) {
            const refused = failed(notOnPage(call.name));
            tracker.toolFinish(refused, signal.aborted);
            return refused;
          }
          // ---------- 4. a page tool ----------
          const raw = await callModelContextTool(call, { signal });
          tracker.toolFinish(raw, signal.aborted);
          // `hideFromModel` fields read as the token in what the model gets and the history keeps (design §8.3 rows 9, 10)
          const output = hideFromModel(call.name, raw);
          // The call may have changed the page (a navigation, a form appearing): let its tools settle first.
          await toolsSettled();
          await refresh();
          return output;
        },
      });

      /**
       * A chat tool's call: its `call` with a context whose `waitForAnswer` marks the call `awaiting-answer` (in this
       * run's copy and through `onToolPhase`) and waits on the registry. A throw answers `Error [failed]`; a call
       * stopped meanwhile answers what its wait resolved with (the cancellation).
       */
      async function answerChatTool(
        tool: ChatTool,
        registry: ChatToolRegistry,
        call: { id: string; name: string; input: unknown },
      ): Promise<ToolOutput> {
        try {
          return await tool.call(call, {
            signal,
            waitForAnswer: (options) => {
              if (!signal.aborted) {
                update(sessionReducer(state, { type: "toolPhase", name: call.name, id: call.id, state: "awaiting-answer" }));
                onToolPhase?.({ id: call.id, name: call.name, state: "awaiting-answer" });
              }
              return waitForAnswer(registry, call.id, signal, options);
            },
          });
        } catch (err) {
          if (signal.aborted) return failed(CANCELLED);
          return failed(`Error [failed]: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      /**
       * A sub-agent's run: one user message (the task), its own tools and step budget, on the same adapter. Its parts are
       * reported nested under the delegate call; its final text is the call's output. Bounded by the sub-agent's
       * `maxSteps`, not by the page tool timeout (it isn't a page tool).
       */
      async function runDelegate(
        sub: WebAgent,
        call: { id: string; name: string; input: unknown },
        parent: RunTracker,
      ): Promise<ToolOutput> {
        const input = (call.input ?? {}) as { task?: unknown; context?: unknown };
        const task = typeof input.task === "string" ? input.task.trim() : "";
        if (!task) return failed(`Error [invalid_input]: delegate_to_${sub.id} needs a "task" string.`);
        const prompt = typeof input.context === "string" && input.context.trim() ? `${task}\n\nContext: ${input.context.trim()}` : task;
        // its own run events, under the delegate call (`ref.parent`), in the same conversation and trace
        const tracker = new RunTracker(newRunRef(conversation, { call: call.id, of: parent.ref }), () => toolsFor(sub).length);
        live.push(tracker);
        tracker.start(adapter.id, sub.id);
        // our own copy of the sub-agent's run (the parent's copy is nested in `state`)
        let nested: SessionState = { messages: [], status: "streaming" };
        let reason: "stop" | "max-steps" | "aborted" | "error" = "stop";
        let error = "";
        let code: string | undefined;
        try {
          for await (const part of adapter.run(
            makeRequest([{ id: newId("u"), role: "user", parts: [{ type: "text", text: prompt }] }], sub, tracker),
          )) {
            if (signal.aborted) break; // superseded or stopped
            tracker.part(part);
            report(part, call.id);
            nested = sessionReducer(nested, { type: "part", part });
            if (part.type === "finish") reason = part.reason;
            else if (part.type === "error") {
              reason = "error";
              error = part.error;
              code = part.code;
            }
          }
        } catch (err) {
          reason = "error";
          error = err instanceof Error ? err.message : String(err);
          code = "run_failed";
        } finally {
          tracker.finish(signal.aborted ? "aborted" : reason, code);
          live.splice(live.indexOf(tracker), 1);
        }
        if (signal.aborted) return failed(CANCELLED);
        if (reason === "error") return failed(`Error [failed]: The ${sub.id} agent failed: ${error}`);
        const answer = answerText(nested.messages);
        if (answer) return text(answer);
        return reason === "max-steps"
          ? failed(`Error [failed]: The ${sub.id} agent stopped after ${sub.maxSteps ?? "its"} steps without finishing.`)
          : text(`The ${sub.id} agent finished without a summary.`);
      }

      let end: RunAgentResult["reason"] = "stop";
      let failure: Extract<AgentStreamPart, { type: "error" }> | undefined;
      try {
        for await (const part of adapter.run(makeRequest(withInterruptions(withPageMoves(messages)), agent, root))) {
          if (signal.aborted) return result("aborted");
          root.part(part);
          report(part);
          if (part.type === "finish") end = part.reason;
          else if (part.type === "error") {
            end = "error";
            failure = part;
          }
        }
      } catch (err) {
        if (signal.aborted) return result("aborted");
        // an adapter that throws on its own signal's abort (instead of `finish: aborted`) after a wrap-up or barge-in
        if ((wrapping || interrupted) && adapterCtrl.signal.aborted) end = "aborted";
        else {
          failure = { type: "error", error: err instanceof Error ? err.message : String(err), code: "run_failed" };
          end = "error";
          report(failure);
        }
      }
      // a wrap-up or a barge-in ends the adapter with "aborted": for the caller the run simply stopped
      return result(signal.aborted ? "aborted" : (wrapping || interrupted) && end === "aborted" ? "stop" : end, failure);
    } finally {
      off();
      mc?.removeEventListener("toolchange", onToolChange);
      signal.removeEventListener("abort", relay);
      wrapUp?.removeEventListener("abort", onWrapUp);
      interrupt?.removeEventListener("abort", onInterrupt);
    }
  }
}

/**
 * What `invoke` runs on without an `adapter`, as `<AgentChat>` picks: `llm`, else the named server `model`, else the
 * provider's agent server (its manifest read first), else, where no agent server answers, the app's `/api/chat`.
 */
async function invokeAdapter({ model, llm }: WebAgentInvokeOptions): Promise<AgentAdapter> {
  if (llm) return llm;
  const server = currentAgentServer();
  if (model) return serverChatAdapter(server ?? defaultAgentServer(), model);
  if (!server) return getDefaultAdapter();
  const state = await server.load();
  return !server.explicit && state.status === "error" && state.reason === "missing" ? getDefaultAdapter() : serverChatAdapter(server);
}

/**
 * One fresh run of `agent` on `text`: what `agent.invoke` does once this module is loaded, and what `useWebAgent`
 * calls. Resolves with the answer; rejects when the run fails (an `Error` with the adapter's message) or `signal`
 * aborts (an `AbortError`).
 */
export async function invokeAgent(agent: WebAgent, text: string, options: WebAgentInvokeOptions = {}): Promise<WebAgentResult> {
  const prompt = typeof text === "string" ? text.trim() : "";
  if (!prompt) throw new TypeError(`${agent.id}.invoke() needs a message, e.g. ${agent.id}.invoke("Reorder my last purchase.").`);
  const { signal = new AbortController().signal, onStep } = options;
  // a standard AbortError (`name`), as in 0.4.0: DOMException's own numeric `code` is not ours to replace
  const aborted = (): unknown => signal.reason ?? new DOMException(en.errors.aborted, "AbortError");
  if (signal.aborted) throw aborted();
  const run = await runAgent({
    adapter: options.adapter ?? (await invokeAdapter(options)),
    agent,
    messages: [{ id: newId("u"), role: "user", parts: [{ type: "text", text: prompt }] }],
    signal,
    onStep: onStep && ((step) => onStep(step)),
  });
  if (run.reason === "aborted" || signal.aborted) throw aborted();
  if (run.reason === "error") throw Object.assign(new Error(run.error ?? en.errors.run_failed), { code: run.code ?? "run_failed" });
  return { text: run.text, steps: run.steps, messages: run.messages };
}
