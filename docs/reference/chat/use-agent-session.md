---
description: "Deprecated: a React hook for a conversation with one adapter about the current page, in the chat's own message shape."
---

# `useAgentSession`

> Deprecated: call [`useAgentChat()`](./use-agent-chat.md), which runs the same session (`chat.session`). It still works and warns once in development; see [Migration](../../more/migration.mdx#use-agent-session).

A React hook for a conversation with one adapter about the current page, in the chat's own message shape. It is what `<AgentChat>` renders and what [`useAgentChat`](./use-agent-chat.md) wraps; reach for it to build a chat UI on the session logic directly.

## Import

```ts
import { useAgentSession } from "@webmcp-agents/chat";
import type {
  AgentSession,
  UseAgentSessionOptions,
} from "@webmcp-agents/chat";
```

## Example

A one-field chat: it sends the message, lists the replies' text, and offers Try again after a failed run.

<include meta='title="components/mini-chat.tsx"'>/_examples/shared/reference/chat/use-agent-session.tsx</include>

## Options

`useAgentSession(adapter, options?)`. The first argument is the adapter; the second is a `UseAgentSessionOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `adapter` | `AgentAdapter` | required | The agent that runs the model loop (the first argument). Create it once, at module scope. |
| `storageKey` | `string \| false` | `"web-agents:chat"` | sessionStorage key for the conversation, so it survives route changes and reloads. `false` keeps it in memory only. |
| `agent` | `WebAgent` | not set | The page's agent ([`defineWebAgent`](./define-web-agent.md)). `tools` is filtered through it (plus one `delegate_to_<id>` tool per sub-agent), the request carries it, and a `delegate_to_*` call runs the sub-agent's own loop on the same adapter, nested under the call (`AgentPart.agent`). Without it the model sees every page tool and no instructions. |
| `chatTools` | `ChatToolRegistry` | the session's own registry | Internal, not public API yet: the tools the chat answers itself (the UI catalog), offered with the page's tools and answered in the chat. Keep one registry for the session's life. |
| `getSnapshot` | `() => unknown` | — | Optional JSON-serializable app state captured when the person sends a message. Persisted next to the conversation (`<storageKey>:snapshots`). The URL is stored on the message as `page`. |
| `applySnapshot` | `(snapshot: { url?: string; app?: unknown }) => void \| Promise<void>` | default URL via `history.replaceState` + `popstate` | Reapply that checkpoint after the fills are rewound (last word for URL + app). With it, no tool `revert` runs. Pass the app's `navigate` for SPA routes. |
| `ui` | `ChatCatalog \| ChatCatalogMap` | — | Components the model may show in the thread ([UI catalog](./chat-ui-catalog.md)), offered as tools through the agent's filter and answered in the chat, not on the page. |

## Returns

An `AgentSession`:

| Name | Type | Description |
|---|---|---|
| `messages` | `AgentMessage[]` | The conversation. |
| `status` | `"idle" \| "streaming" \| "error"` | Whether a run is streaming, or the last one failed. |
| `error` | `SessionError \| undefined` | The last run's failure: `{ message, code? }`. |
| `tools` | `ToolDescriptor[]` | What the model sees right now: the page's tools (without the names the server answers itself, `load_skill` and `read_skill_file`) through the agent's filter, plus its delegate tools. |
| `adapterStatus` | `AdapterStatus` | The adapter's status, kept current through its `subscribe()`. An adapter without `status()` is `ready`. |
| `agent` | `WebAgent \| undefined` | The agent in use. |
| `send(text, options?)` | `(text: string, options?: SendOptions) => void` | Trim `text` and start a run. `options.quotes`: passages quoted from the page (`{ text, shortened?, source?: { path } }[]`), sent as quote parts before the text and capped to the [limits](./chat-request-schema.md#limits) (8 quotes, 2000 characters each). Ignored when `text` is empty (quotes alone never send), while streaming, or while a restore is rewinding the page. |
| `stop()` | `() => void` | Abort the run; open tool calls become `cancelled`. While a [catalog](./chat-ui-catalog.md) question waits it wraps up softly: the question is answered `cancel`, the model reads that, and no further step runs. |
| `retry()` | `() => void` | Resume the interrupted turn from its last finished tool call. Ignored while streaming or with no user message. |
| `restore(messageId)` | `(messageId: string) => Promise<RestoreResult \| undefined>` | Cursor-like rewind to before that **user** message: stop the run, drop that turn and everything after it, rewind the dropped span's field fills (and, without `applySnapshot`, each done tool's optional [`revert`](../core/define-web-tool.md)), reapply that turn's URL / optional app snapshot. Returns `{ restoredText, reverted, skipped, snapshotApplied }` for the composer and tests, or `undefined` when [`canRestoreTo`](./session-reducer.md#canrestoreto) says no or another restore is under way. See [Restore](#restore). |
| `reset()` | `() => void` | Stop and start a new conversation. |
| `awaitingAnswer` | `boolean` | A catalog question waits for the person. `send` works while streaming then: the question is answered `cancel`, and the message is sent once the run has wrapped up. |
| `openVoice(options)` | `(options: { language: string; translate: Translate; deviceId?: string }) => VoiceBridge` | Open the conversation to a voice engine: returns `{ context, close(), onReset(listener) }`, the [`VoiceContext`](./voice-types.md) a `VoiceEngine`'s `start` takes. Both sides' transcripts become messages, tool calls run through the same path as a typed turn (the agent's tool selection, the confirm gate, redaction), a cascade `send` cuts a typed run at its next step boundary, and `interrupt()` marks the reply `interrupted` (the next request tells the model), also after its run ended while it was still being said. Phrases said while a run streams are sent together as one message. `onReset` is told when a new conversation or a restore drops the turns a session speaks for (voice mode ends then). `close()` keeps every message. `useVoiceMode` (what `<AgentChat voice>` runs) calls it in the person's press. |
| `uiCall(part)` | `(part: AgentPart) => ChatUICall \| undefined` | The catalog call a tool part shows (`component`, `input`, `state`, `result`, `answer`), or `undefined` for a page tool, a failed call or a name not in `ui`. |

### What a run does

1. Waits for the page's tools to settle (no `toolchange` for 100 ms, at most 1.5 s), then reads them.
2. Calls `adapter.run()` with the messages, a `tools` getter that always returns the latest list, an `AbortSignal` and a `callTool` that runs [`callModelContextTool`](./call-model-context-tool.md) with that signal.
3. After each tool call, waits for the tools to settle again (150 ms quiet, at most 1.5 s) and refreshes them, since the call may have navigated or opened a form.
4. Feeds every stream part to [`sessionReducer`](./session-reducer.md). Core `park` and `start` agent events mark the open call of that tool as `awaiting-confirmation` or `running`.
5. A call the server answered itself (it arrives with its result in the same response) is recorded as `done` and never runs on the page.

### Restore

`restore(userMessageId)` is conversation rewind, not a single-field undo toast. The built-in chat exposes it as a restore icon under each user message it can rewind to ([`canRestoreTo`](./session-reducer.md#canrestoreto)).

**Confirmed actions are a hard stop.** A call to a tool with `requireConfirmation` or `destructive` that finished is
marked `committed`: the person clicked "Place order" or "Book flight", or the tool says it can't be undone. No user
message at or before it can be restored; only later ones can. Leave orders and bookings out of `getSnapshot`.

1. Stops any in-flight run and truncates messages to everything **before** that user message at once. Until the page
   is restored, `send` is ignored (a message typed meanwhile is neither cut off nor run against a half-restored page).
2. Collects the tool parts from that user message onward (nested `delegate_to_*` runs included), whatever their state:
   a call cancelled after the cursor typed (Stop, a confirm gate that gave up) left its fills too.
3. Writes prior field values back, newest first, when the in-memory fill journal still has them (skipped after a
   reload). A password field is never rewound: its previous value never reaches listeners.
4. **With `applySnapshot`:** rehydrates `{ url: message.page, app }` only (no tool `revert`: a revert's `history.back()`
   fights SPA `navigate`). **Without it:** calls each done tool's optional `revert`
   ([`getRegisteredWebTool`](../core/create-web-agents.md)), waits for a `history.back()` one started to land, then
   restores the URL best-effort via `history.replaceState` + `popstate` (no new history entry).
5. Returns the dropped text so the UI can put it in the composer.

App payloads survive reload via `<storageKey>:snapshots`. `skipped` lists the done tools with no `revert`; the chat still truncates. Wire `getSnapshot` / `applySnapshot` in apps that own cart or route state.

## Notes

- **Retry resumes.** It sends [`resumable(messages)`](./session-reducer.md#resumable): the conversation through the last tool call that finished, so nothing is done twice (no second add to cart). With nothing finished, the turn starts over from the user's message.
- **Restore rewinds.** It drops a user turn and reverses page side effects best-effort; Retry continues an interrupted turn forward.
- Only the last 60 messages are stored. Loading from storage marks any open call (`running`, `awaiting-confirmation`, `awaiting-answer`) as `cancelled`. Fill reverse needs the live journal, so it is skipped after a reload; `revert` still runs when the tool is on the page.
- A new `send` or `retry` aborts a previous run; parts from a superseded run are dropped.
- An adapter that throws becomes an `error` part with the thrown message.
- Unmounting aborts the run.
- Render it under `<WebAgentsProvider>` (or any page with `document.modelContext`); without WebMCP `tools` is empty.

## See also

- [Add the chat](../../build/add-the-chat.mdx), the page that teaches the chat
- [`useAgentChat`](./use-agent-chat.md), the same session as AI SDK `UIMessage`s
- [`sessionReducer` and `resumable`](./session-reducer.md)
- [`callModelContextTool`](./call-model-context-tool.md) and [`listToolDescriptors`](./list-tool-descriptors.md)
- [`<AgentChat>`](./agent-chat.md)
