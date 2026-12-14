---
description: "The chat session as a pure state machine: the messages, whether a run is streaming, and the last error."
---

# `sessionReducer`

The chat session as a pure state machine: the messages, whether a run is streaming, and the last error. Use it when you manage a conversation yourself or test one in Node; [`useAgentSession`](./use-agent-session.md) feeds it adapter stream parts and core agent events. `resumable` decides what Retry sends; `canRestoreTo` decides where a restore may go.

## Import

```ts
import { canRestoreTo, resumable, sessionReducer } from "@webmcp-agents/chat";
import type {
  SessionAction,
  SessionError,
  SessionState,
} from "@webmcp-agents/chat";
```

## Example

Play what an adapter streams into a session, then ask what Retry would send after the run failed.

<include meta='title="session.ts"'>/_examples/shared/reference/chat/session-reducer.ts</include>

## Options

`sessionReducer(state, action)` is a reducer, so `useReducer(sessionReducer, { messages: [], status: "idle" })` works as is. `resumable(messages)` takes only the messages.

| Name | Type | Default | Description |
|---|---|---|---|
| `state` | `SessionState` | required | The session so far: `messages: AgentMessage[]`, `status: "idle" \| "streaming" \| "error"` and `error?: SessionError`. A new conversation is `{ messages: [], status: "idle" }`. |
| `action` | `SessionAction` | required | What happened: one of the actions below. |

A `SessionError` is `{ message: string; code?: "chat_disabled" | "rate_limited" | "bad_request" | "network" }`: the failure's text and a code the widget can explain.

### Actions

| Action | Effect |
|---|---|
| `{ type: "send", id, text, page?, quotes? }` | Appends a user message: one quote part per entry of `quotes` (`{ text, shortened?, source? }`), in the order given, then one text part. Quotes are capped to `LIMITS` on the way in: empty ones dropped, at most 8, each cut to 2000 characters and then marked `shortened`. `page` is the path the person sent it from. `status` becomes `streaming`; clears `error`. |
| `{ type: "part", part, within? }` | Applies one [`AgentStreamPart`](./adapter-types.md#agentstreampart) (below). With `within`, the part belongs to a sub-agent's run behind the `delegate_to_*` call with that id: it is applied to that call's nested messages (`AgentPart.agent.messages`) by the same state machine. A nested `finish` or `error` ends only the nested run; the parent stays streaming. |
| `{ type: "toolPhase", name, id?, state, prompt? }` | A running call changed phase. Without `id` (a core agent event): sets the newest open call of that tool name to `state` (`"running"` or `"awaiting-confirmation"`) and `prompt`; calls run one at a time, so the name is enough. With `id`: that call only, used for `"awaiting-answer"` (a call the chat answers itself, waiting for the person). Reaches nested calls too. |
| `{ type: "committed", id }` | Marks the `done` call `id` (nested ones too) `committed`: its tool is confirm-gated or `destructive`, so no restore may go to before it (`canRestoreTo`). [`useAgentSession`](./use-agent-session.md) sends it after such a call's result. No-op for a call that is not `done`. |
| `{ type: "stop" }` | `status` becomes `idle`; every open call (`running`, `awaiting-confirmation` or `awaiting-answer`), nested ones included, becomes `cancelled`. |
| `{ type: "retry" }` | No-op without a user message. Otherwise `status` becomes `streaming` and the messages become `resumable(messages)`. |
| `{ type: "restore", beforeId }` | No-op when `beforeId` is not a user message. Otherwise keeps messages before that id, sets `status` to `idle`, and clears `error`. It does not check `canRestoreTo`: [`useAgentSession.restore`](./use-agent-session.md#restore) does, then sends this action and rewinds the page (fills / `revert` / snapshot). |
| `{ type: "reset" }` | Back to the empty session. |

### Stream parts

| Part | Effect |
|---|---|
| `message-start` | Appends an empty assistant message. |
| `text-delta` | Appends to the message's last text part, or adds one. |
| `reasoning-start` | Adds an empty reasoning part: the "Thinking" row of a thought that has no words yet. |
| `reasoning-delta` | Appends to the message's last reasoning part, or adds one. |
| `reasoning` | With an `id`, replaces the message's last reasoning part with the finished thought (its whole text and `providerMetadata`); without one, adds a reasoning part. Either way the stored part is the finished thought, sent back on the next request. |
| `tool-call` | Adds a tool part in state `running`. |
| `tool-result` | That call becomes `done` with its `output` (also for a call the server answered itself). |
| `tool-error` | That call becomes `cancelled` when [`isCancelled(error)`](./call-model-context-tool.md#cancelled-and-iscancelled), else `error`. |
| `step-finish` | No change. |
| `finish` | `status` becomes `idle`; with `reason: "aborted"`, open calls become `cancelled`. |
| `error` | `status` becomes `error`, `error` is set, open calls become `cancelled`. |

## Returns

`sessionReducer` returns the next `SessionState` (the same object when a `toolPhase` changed nothing).

### `resumable`

`resumable(messages: AgentMessage[]): AgentMessage[]` returns a new array: what Retry sends. It is the conversation through the last tool call that finished (`done` or `error`) after the last user message. What came after it goes: unfinished calls (dropped, not reported to the model as "Cancelled by the user") and a reply cut short. With no finished call, it returns the messages through the last user message, so the turn starts over. Without any user message it returns `messages` unchanged.

### `canRestoreTo`

`canRestoreTo(messages: readonly AgentMessage[], messageId: string): boolean` is whether the chat can restore to before
the user message `messageId`: something comes after it, and no `committed` call (a confirmed order or booking) comes
at or after it. Once the person confirmed something irreversible, no turn before it can be rewound. The chat's restore
control and `session.restore` both ask it; `useAgentChat` exposes it as `canRestore(messageId)`.

## Notes

- Pure and DOM-free: safe to test in Node.
- `useAgentSession` applies `stop` to a conversation loaded from sessionStorage, so a reload never shows a call as still running.

## See also

- [Add the chat](../../build/add-the-chat.mdx), the page that teaches the chat
- [`useAgentSession`](./use-agent-session.md)
- [Adapter types](./adapter-types.md)
- [Tool error codes](../core/tool-error.md)
