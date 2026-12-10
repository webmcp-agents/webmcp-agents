# Group 1: Shared groundwork (handoff)

## 1. Tasks

- 1.1 done: `QuotePart`, `awaiting-answer` in `ToolCallState`, plus `QuoteInput` and `SendOptions` (types.ts).
- 1.2 done: `LIMITS.quotes` 8, `LIMITS.quote` 2000, `LIMITS.structuredContentBytes` 8192; schema has the quote part,
  the state and `structuredContent`; tests in `test/validate.test.ts` (new file; there was none).
- 1.3 done: reducer `send` takes `quotes`, `useAgentSession.send(text, { quotes })`, `useAgentChat().sendMessage({ text, quotes })`;
  reducer tests added.
- 1.4 done: `readParts` reads `tool-output-available` / `tool-output-error`; the cloud adapter records such a call and
  never hands it to `callTool`; `toUIMessages` writes quotes as `data-quote` parts in order. Tests in `test/wire.test.ts`.
- 1.5 done: chat-answered tool registry in `session/chat-tools.ts`, routed in `run-agent.ts` `callTool` before the
  delegate branch and page tools. Tests in `test/chat-tools.test.ts` (resolve from outside → next request carries it).
- 1.6 done: docs (see section 2). Docs check not run (deferred).
- 1.7 done: `notes/compat.md`. Desk check only.
- 1.8 deferred (`pnpm check`, run by the orchestrator).

Tests are written, not run. `pnpm --filter @webmcp-agents/chat typecheck` and `... testing typecheck` pass (tests included).

## 2. Files

Created: `packages/chat/src/session/chat-tools.ts`, `packages/chat/test/validate.test.ts`,
`packages/chat/test/chat-tools.test.ts`, `notes/compat.md`, this note.

Changed (packages/chat): `src/types.ts`, `src/shared.ts`, `src/server/validate.ts`, `src/adapter/wire.ts`,
`src/adapter/cloud.ts`, `src/session/reducer.ts`, `src/session/run-agent.ts`, `src/session/use-agent-session.ts`,
`src/session/use-agent-chat.ts`, `src/components/ToolCallCard.tsx` (one STATUS row), `src/customize/types.ts`,
`src/customize/en.ts`, `src/locales/ar.ts`, `src/locales/es.ts`, `test/reducer.test.ts`, `test/wire.test.ts`.

Changed (docs): `reference/chat/chat-request-schema.md`, `session-reducer.md`, `use-agent-session.md`,
`use-agent-chat.md`, `adapter-types.md`, `chat-messages.md`, `security/limits.mdx`.

`packages/testing` needed no change.

## 3. Public surface (exact)

### Types (`packages/chat/src/types.ts`; all re-exported by `export type * from "./types"`)

```ts
export type ToolCallState = "running" | "awaiting-confirmation" | "awaiting-answer" | "done" | "error" | "cancelled";

export interface QuotePart {
  type: "quote";
  text: string;               // ≤ LIMITS.quote
  shortened?: true;
  source?: { path: string };  // same-origin path; the server drops others (group 4)
}
export type QuoteInput = Omit<QuotePart, "type">;
export interface SendOptions { quotes?: readonly QuoteInput[] }

export type AgentPart = { type: "text"; text: string } | QuotePart | { type: "reasoning"; … } | { type: "tool"; … };
```

Quote parts sit on user messages only, before the text part. The schema refuses a quote on an assistant message.

### Who sets `awaiting-answer`

The session, never core. When a chat tool's `call` invokes `ctx.waitForAnswer()`, `runAgent` sets the call to
`awaiting-answer` in its own state and calls `onToolPhase({ id, name, state: "awaiting-answer" })`; `useAgentSession`
dispatches that as `{ type: "toolPhase", name, id, state: "awaiting-answer" }`. The reducer's `toolPhase` action now
takes an optional `id` (match that call only) and the state `"awaiting-answer"`. `awaiting-answer` is in the reducer's
open set: `stop`, an aborted `finish`, an `error` part and a reload turn it into `cancelled`.
`useAgentChat().toolPhase(part).phase` can be `"awaiting-answer"`. `toUIMessages` renders it `input-available`
(rendering) / `output-error` "interrupted" (model). `ToolCallCard` shows the chip `tool.awaitingAnswer`
(`data-status="awaiting-answer"`); no Confirm/Decline, no prompt. Group 3 owns the rest of that card.

### Send

```ts
session.send(text: string, options?: SendOptions): void            // useAgentSession
chat.sendMessage(input: { text: string; quotes?: readonly QuoteInput[] }): void   // useAgentChat
sessionReducer(state, { type: "send", id, text, page?, quotes?: readonly QuoteInput[] })
userMessage(id, text, page?, quotes?)   // internal, reducer.ts
```

Blank text never sends (quotes alone do nothing). Quotes are capped inside `userMessage` (so the reducer and the run
agree): empty text dropped, first 8 kept, each cut to 2000 and marked `shortened: true`. Only `text`, `shortened`,
`source.path` are copied. `<AgentChat>`'s composer still calls `session.send(text)`; group 4 passes the chips.

### UI messages

`toUIMessages` writes each quote as `{ type: "data-quote", data: { text, shortened?, source? } }` (module-local in
`adapter/wire.ts`: `QUOTE_UI_PART = "data-quote"`, type `QuoteUIData`; export them when you need them), in order,
before the text. Both for
rendering and for the server. `convertToModelMessages` drops data parts unless given `convertDataPart`, so **until
group 4 lands, quotes do not reach the model**. Group 4: pass `convertDataPart` to `createAgentUIStreamResponse` in
`server/handler.ts` (it forwards it to `convertToModelMessages`) and turn `data-quote` into the escaped
`<quote page="…">` text part. Placement is already before the text.

### Chat-answered tool registry (`packages/chat/src/session/chat-tools.ts`, internal: not exported from the index)

```ts
interface ChatToolCall { id: string; name: string; input: unknown }
interface WaitForAnswerOptions { cancelled?: ToolOutput }   // default: { content:[{type:"text",text:CANCELLED}], isError:true }
interface ChatToolContext {
  signal: AbortSignal;                                         // the run's
  waitForAnswer(options?: WaitForAnswerOptions): Promise<ToolOutput>;   // sets awaiting-answer; no timeout
}
interface ChatTool extends ToolDescriptor {                    // name, description, inputSchema: what the model is offered
  reserved?: boolean;                                          // default false
  call(call: ChatToolCall, ctx: ChatToolContext): Promise<ToolOutput>;
}
interface ChatToolRegistry {
  register(tool: ChatTool): () => void;   // throws: taken name, invalid name (/^[a-zA-Z0-9_.-]{1,128}$/), server name
  get(name: string): ChatTool | undefined;
  list(): readonly ChatTool[];
  answer(callId: string, output: ToolOutput): boolean;   // from outside; false if not waiting; counts once
  cancel(callId?: string): string[];                      // one or all waiting; each resolves with its `cancelled`
  waiting(): readonly string[];
  subscribe(listener: () => void): () => void;            // tool added/removed, call starts/stops waiting
}
function createChatToolRegistry(): ChatToolRegistry;
function waitForAnswer(registry, id, signal, options?): Promise<ToolOutput>;   // what ctx.waitForAnswer calls
function offeredTools(page: readonly ToolDescriptor[], registry?): ToolDescriptor[];
function resolveChatTool(name, page, registry?): ChatTool | undefined;
```

How to plug in: create one registry per session, `register` each tool, pass it as `runAgent({ chatTools })`, or
`useAgentSession(adapter, { chatTools })` (option marked `@internal`, not in the docs; group 3 decides whether `ui`
builds it inside the session instead). A catalog tool's `call` validates input, then returns
`ctx.waitForAnswer({ cancelled: <its cancel-outcome result> })`; the component calls
`registry.answer(call.id, result)`. A display-only tool returns its `shown` result without waiting.

Cancelled: Stop aborts the run's signal → every wait resolves with its `cancelled` output (the cloud adapter then
yields `finish: aborted`). Explicit: `registry.cancel(id?)`. D13 (send while a question waits: cancel, let the run end
without another model step, then start the new run) is **not** implemented: group 3 calls `registry.cancel()` in
`send` and handles the run ending.

`runAgent` options added: `chatTools?: ChatToolRegistry`, `onToolPhase?(p: { id; name; state: "awaiting-answer" })`.

### Resolution order (in `callTool`)

1. A registered chat tool, when `reserved`, or when no page tool currently has its name.
2. `delegate_to_<id>` of the agent.
3. A name in `SERVER_TOOL_NAMES` (`["load_skill", "read_skill_file"]`, exported from `shared.ts`): answered
   `notOnPage(name)` as an error, never run on the page (a server-answered call never reaches here).
4. The page tool through `callModelContextTool`.

Offered tools (`offeredTools`, then the agent's `selectTools` filter, then delegates): page tools minus
`SERVER_TOOL_NAMES` and minus names a reserved chat tool owns, then the chat tools (non-reserved ones only when no
page tool has the name; the clash is logged once in development, `console.warn`, which covers R-UI-7's log).
`useAgentSession().tools` uses the same rule. Agent `tools` arrays/functions see chat tools like page tools (R-UI-8).

### A server-answered call

Stream: `tool-input-available` (not provider-executed) then `tool-output-available` (not `preliminary`) or
`tool-output-error` for the same id. `readParts` yields `tool-call`, then `tool-result { id, output }` (output: an MCP
result as is, anything else wrapped as one text item (`asToolOutput`, module-local); an output with `isError` becomes
`tool-error`) or `tool-error { id, error }`. The cloud adapter marks the part `done`/`error` with that output and
removes it from the calls it runs. The session sees an ordinary `tool-call` + `tool-result` (the reducer needed no
change). If a step's only calls were server-answered, the cloud adapter ends the run (`finish: stop`): group 5's
server must loop within the request (D22) so the reply arrives in the same response.

### Limits (`shared.ts` `LIMITS`, re-exported from `/server`)

`quotes: 8`, `quote: 2000`, `structuredContentBytes: 8192` (JSON length of `structuredContent`). Schema: quote part
`{ type:"quote", text ≤ 2000, shortened?: true, source?: { path ≤ 2000 } }`; per message ≤ 8 quotes, user role only;
tool `state` enum gains `awaiting-answer`; `toolOutput.structuredContent?: record ≤ 8192`.

### Strings

`tool.awaitingAnswer`: en "Waiting for your answer", ar "بانتظار إجابتك", es "Esperando tu respuesta"
(`ChatMessages["tool"]["awaitingAnswer"]: Message<{ tool: string }>`). Row added to `docs/reference/chat/chat-messages.md`.

## 4. Choices and deviations

- The registry lives in its own file, `session/chat-tools.ts`; `run-agent.ts` routes to it (the task said "in
  run-agent.ts"). Kept internal (no index export, no reference page) because no public API was asked for yet.
- D3 reads "reserved names resolved before page tools" and "a page tool that clashes with a catalog id wins". Both
  hold through `ChatTool.reserved`: catalog tools leave it false (page wins), a name the chat must own sets it true.
- Offering chat tools (task 3.3's "append descriptors before the agent's tools filter") is done generically here by
  `offeredTools`, so group 3 only registers.
- `SERVER_TOOL_NAMES` (name not in design.md) is dropped from page tools on the client too, and a call to one never
  runs a page tool. Group 5 still does the server side's drop + dev log.
- `QuoteInput`, `SendOptions`, `QUOTE_UI_PART`, `QuoteUIData`, `asToolOutput`, `LIMITS.structuredContentBytes`:
  names design.md does not give.
- Quotes are capped in the session, not only in the composer, so a direct `send` cannot produce a 400.
- One new string (`tool.awaitingAnswer`) because `ToolCallCard`'s state map must cover every state.

## 5. Unverified or fragile

- No test was run. Most likely to need a touch: `test/chat-tools.test.ts` (runAgent in Node with the real cloud
  adapter and a stubbed fetch; it relies on `toolsSettled` and `onAgentEvent` being no-ops without `document`, as
  `run-events.test.ts` does) and the dev-warning assertion (`process.env.NODE_ENV` is "test" in Vitest).
- `wire.test.ts` asserts `convertToModelMessages` drops `data-quote` (checked in the installed `ai` source: data parts
  go through `convertDataPart`, absent → ignored; `validateUIMessages` accepts any `data-*` part).
- Knip: `createChatToolRegistry` and the `ChatTool*` types are imported only by tests and `use-agent-session.ts`
  (types). If Knip counts test-only use as unused, the fix is group 3 using it in src (it will).
- `<AgentChat>`'s "thinking" indicator and `busyTool` only look at `running` / `awaiting-confirmation`: while a call
  is `awaiting-answer` the chat would show "thinking". Group 3's.
- Rollback: a stored `awaiting-answer` crashes a v0.6.0 `ToolCallCard` (see `notes/compat.md`); mitigation is group 3's call.

## 6. Dependencies

None.

## 7. Pending edits in others' files

None.
