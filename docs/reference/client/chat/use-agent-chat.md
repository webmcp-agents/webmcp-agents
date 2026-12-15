---
description: "The chat as a useChat-shaped React hook: the conversation as AI SDK UIMessages, the adapter choice and its memory, the adapter's status and models, and the suggestions."
---

# `useAgentChat`

The chat as a `useChat`-shaped React hook: the conversation as AI SDK `UIMessage`s, the adapter choice and its memory, the adapter's status and models, and the suggestions. Use it to render the chat with your own components (shadcn/ui's AI patterns, or anything that reads `UIMessage` parts). [`<AgentChat>`](./agent-chat.md) is built on it, so a custom UI and the built-in widget agree on every state.

## Import

```ts
import { useAgentChat } from "@webmcp-agents/client/chat";
import type {
  AgentChatError, AgentChatState, ToolPhase, ModelName, UseAgentChatOptions, ConfirmControls, ConfirmProps,
  DeclineProps,
} from "@webmcp-agents/client/chat";
```

## Example

A minimal chat: text parts, a tool call that says when it is parked for the person's click, with Confirm and Decline when its confirm gate waits, the starter prompts, and Stop and Try again. The root carries `data-web-agents-ui`: the confirm markers count only inside library UI.

<include meta='title="components/my-chat.tsx"'>/_examples/shared/reference/client/chat/use-agent-chat.tsx</include>

The `agent-chat` block of the `@webmcp-agents` registry is a complete chat built this way: see [Use your shadcn components](../../../more/shadcn-chat-blocks.mdx).

## Options

`useAgentChat(options?)` takes a `UseAgentChatOptions`; every option is optional.

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `ModelName \| readonly ModelName[]` | the server's default model | A model of the provider's [agent server](../../server/create-web-mcp-agent-server.md) by name (`"fast"`), or several for a switcher: `adapters` lists them, the first selected, and the person's choice is remembered in localStorage (`web-agents:chat:adapter`) while it is still offered. Without a provider, the server at `/api/agents`. With neither `model` nor `llm`, the server's default model; where no agent server answers, the chat says it isn't configured. |
| `llm` | `AgentAdapter` | not set | A model that runs on the device ([`createLocalLLM`](../local/create-local-llm.md)), with the agent's own instructions. Alone, the chat runs on it only; beside `model`, it is the switcher's last entry. |
| `agent` | `WebAgent` | not set | The page's agent ([`defineWebAgent`](../../core/agent/define-web-agent.md)): its instructions, the tools it may use and its sub-agents. Without it the model sees every page tool and no instructions. |
| `storageKey` | `string \| false` | `"web-agents:chat"` | sessionStorage key for the conversation, so it survives route changes and reloads. `false` keeps it in memory only. |
| `getSnapshot` | `() => unknown` | — | Optional JSON-serializable app state captured per user turn (passed through; persisted with the session). |
| `applySnapshot` | `(snapshot: { url?: string; app?: unknown }) => void \| Promise<void>` | default URL restore | Reapply a stage checkpoint once the fills are rewound; with it, no tool `revert` runs (SPA apps should `navigate(url)` and rehydrate `app`). |
| `messages` | `ChatMessagesInput` | English | Overrides of the [message catalog](./chat-messages.md), for the text the hook words: `error.text`, the built-in suggestion, and `t`. |
| `locale` | `ChatLocale` | `"en"` | BCP 47, for plurals and number formatting in that text. An invalid tag is `"en"`. |
| `ui` | `ChatCatalog \| ChatCatalogMap` | — | Components the model may show in the thread ([UI catalog](../ui/chat-ui-catalog.md)): each is offered as a tool, through the agent's `tools` filter. `toolPhase(part).ui` holds a catalog call. |

## Returns

An `AgentChatState`:

| Name | Type | Description |
|---|---|---|
| `messages` | `UIMessage[]` | The conversation for rendering. `text` and `reasoning` parts carry `state` (`streaming` on the last part while the run streams); a user message's quotes are `data-quote` parts (`data: { text, shortened?, source?: { path } }`) before its text; tool calls are `dynamic-tool` parts with `input-available` (running, parked or awaiting an answer), `output-available` or `output-error` (`errorText`; a cancelled call carries `Error [cancelled]: …`). Messages left empty are kept. |
| `status` | `"submitted" \| "streaming" \| "ready" \| "error"` | AI SDK `ChatStatus` names: `submitted` until the reply's first part, then `streaming`, then `ready`; `error` after a failed run. |
| `error` | `AgentChatError` | The last run's failure: `text` (the catalog's words for it, in `messages` and `locale`), `code` (a [`ChatErrorCode`](./chat-error-codes.md); `unknown` when the adapter gave none), `message` (the adapter's own words, for logs) and `detail` (the server's explanation, shown as is under `text`: a model error's status and provider message; only a development server sends it, so a page needs no check of its own). |
| `t` | `Translate` | The translate function for `messages` and `locale` ([`createTranslator`](./create-translator.md)), for your UI's own strings. |
| `sendMessage({ text, quotes? })` | `(input: { text: string; quotes?: readonly QuoteInput[] }) => void` | Send a message. `quotes`: passages quoted from the page (`{ text, shortened?, source?: { path } }`), sent before the text and capped to the limits. Ignored when `text` is empty (quotes alone never send) or while streaming. |
| `stop()` | `() => void` | Stop the run; open tool calls become `cancelled`. While a [catalog](../ui/chat-ui-catalog.md) question waits it wraps up softly: the question is answered `cancel` and the model reads that, with no further step. |
| `regenerate()` | `() => void` | Resume the interrupted turn from its last finished tool call, so nothing is done twice. |
| `clear()` | `() => void` | Stop and start a new conversation. |
| `restore(messageId)` | `(messageId: string) => Promise<RestoreResult \| undefined>` | Rewind to before that user message: stop the run, drop that turn and everything after it, put back the fields its calls filled (and, without an app snapshot, run each done call's `revert`), reapply the turn's URL / app snapshot. Resolves to `{ restoredText, reverted, skipped, snapshotApplied }`: the dropped text for the composer, the tools whose `revert` ran, the done tools with no `revert`, and whether a page checkpoint ran. `undefined` (nothing done) when `canRestore(messageId)` is false or another restore is under way. A message sent meanwhile waits for it. |
| `canRestore(messageId)` | `(messageId: string) => boolean` | Whether `restore(messageId)` would do anything: a user message with something after it and no confirmed action (an order placed, a flight booked) from it on. Show a restore control only where it is true. |
| `tools` | `ToolDescriptor[]` | What the model sees right now: the page's tools through the agent's filter, plus its delegate tools. |
| `suggestions` | `string[]` | Starter prompts derived from the page's tools. |
| `adapters` | `readonly AgentAdapter[]` | The adapters on offer. |
| `adapter` | `AgentAdapter` | The one in use. |
| `selectAdapter(id)` | `(id: string) => void` | Switch adapter and remember the choice. |
| `adapterStatus` | `AdapterStatus` | Whether the adapter is ready: see [`AdapterStatus`](../adapter-types.md#adapterstatus). |
| `models` | `readonly ModelChoice[]` | The current adapter's models, when it offers any (otherwise empty). |
| `selectModel(id)` | `(id: string) => Promise<void>` | Switch the adapter's model. Absent when the adapter has none to choose. |
| `prepare(signal)` | `(signal?: AbortSignal) => Promise<void>` | Start the adapter's opt-in setup, such as a model download; aborting `signal` cancels it. Absent when the adapter needs none. |
| `agent` | `WebAgent \| undefined` | The agent in use. |
| `toolPhase(part)` | `(part: UIMessage["parts"][number]) => ToolPhase \| undefined` | The web-agents state of a tool part: `phase` is `"parked"` (waiting for the person's click on the page, with `prompt` to show), `"awaiting-answer"` (waiting for the person to answer something the chat shows itself; nothing on the page is parked), `"running"`, `"done"`, `"error"` or `"cancelled"`; for a `delegate_to_<id>` call, `agent` holds the sub-agent's id and its nested run as `UIMessage`s. While parked on core's confirm gate (not a `waitingForUser` wait or a paused form), `confirmProps` and `declineProps`: spread each on a button of your own and the person's click on it confirms or declines the call (`{ type: "button", "data-web-agents-confirm" \| "data-web-agents-decline": <tool id>, "aria-label" }`; see [Ask the person](../../../more/ask-the-person.mdx)). `undefined` for parts that are not tool calls. For a [UI catalog](../ui/chat-ui-catalog.md) call, `ui` is its `ChatUICall` (`component`, `input`, `state`, `result`, `answer`): render it with your own primitives, or with `ui.component.render(ui)`. |
| `awaitingAnswer` | `boolean` | A catalog question waits for the person. `sendMessage` works while streaming then: it dismisses the question (answered `cancel`) and sends the message once the run has wrapped up. Keep the composer usable. |
| `session` | `AgentSession` | The underlying session, in the chat's own message shape (`messages`, `status`, `send`, `stop`, `restore`… and `openVoice`, which opens a voice session in this conversation): what [`useVoiceMode`](./use-voice-mode.md) opens voice turns in. Pass it on; nothing else needs it. |
| `server` | `AgentServerClient \| undefined` | The provider's agent server ([`AgentServerClient`](../../core/agent-server.md#returns)), whose manifest says which voice features the server offers: pass the whole result as `chat` to [`useDictation`](./use-dictation.md), [`useReadAloud`](./use-read-aloud.md) and [`useVoiceMode`](./use-voice-mode.md). Undefined without a provider, or with `endpoint={false}`. |

## Notes

- The `UIMessage` shape is canonical: nothing web-agents-specific is added to parts. `toolPhase` is the one extra, and quotes use AI SDK's own data parts (`data-quote`).
- Reasoning parts keep their `providerMetadata` (signed thinking); the hook renders what the session has and never mutates it.
- Create an `llm` once, at module scope: the session and the status hook key on its object. Server models by name are shared per page.
- Render it under `<WebAgentsProvider>` (or any page with `document.modelContext`); without WebMCP `tools` is empty.
- `ConfirmProps` and `DeclineProps` type `toolPhase(part).confirmProps` / `.declineProps` (`ConfirmControls` holds both); they carry no handler: core listens for the person's trusted click on the marked button, so no script can confirm for them.

## See also

- [Add the chat](../../../build/add-the-chat.mdx) and [Use your shadcn components](../../../more/shadcn-chat-blocks.mdx)
- [`<AgentChat>`](./agent-chat.md), the built-in widget
- [`useWebAgent`](./use-web-agent.md), to run an agent with no chat
- [Adapter types](../adapter-types.md)
