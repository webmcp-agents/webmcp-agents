---
description: "Every string the chat shows, by key: English built in, any part overridable from an object or JSON, with placeholders, plurals and functions."
---

# `ChatMessages`

Every user-visible string of the chat, `aria-label`, `placeholder`, `title` and screen-reader announcement comes from
one catalog, `ChatMessages`; no string lives outside it. English is built in as `en`. Use
[`<AgentChat messages>`](./agent-chat.md#props) (or `useAgentChat({ messages })`) to change any of it, in any language:
a partial object at any depth, plain JSON included.

## Import

```ts
import { en } from "@webmcp-agents/client/chat";
import type {
  ChatMessages, ChatMessagesInput, Message, MessageKey,
} from "@webmcp-agents/client/chat";
```

## Example

```tsx
<AgentChat
  messages={{
    title: "Field Store assistant",
    composer: { placeholder: "Ask about an order" },
    tool: { awaitingConfirmation: "Click the highlighted button" },
    steps: "{count, plural, one {# step} other {# steps}}",
  }}
/>
```

The same from a JSON file, in Arabic, with a function where a template is not enough:

```json
{
  "locale": "ar",
  "messages": {
    "title": "مساعد المتجر",
    "steps": "{count, plural, zero {لا خطوات} one {خطوة واحدة} two {خطوتان} few {# خطوات} many {# خطوةً} other {# خطوة}}"
  }
}
```

## Options

A `ChatMessagesInput` is any part of `ChatMessages`; a key left out, or set to `null`, shows English.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` | `"Assistant"` | The panel's heading. The `title` prop wins. |
| `launcher` | `{ open, close }` | "Open assistant" / "Close assistant" | The launcher's accessible name; `{title}` is the title. |
| `header` | `{ close, newChat }` | | The header's icon buttons. |
| `composer` | `{ placeholder, send, stop, label }` | | The message box and its buttons. |
| `empty` | `{ title, hint }` | | The empty conversation (`title` is empty, and then not shown). |
| `adapter` | `{ label, server, serverNamed, onDevice, unavailable }` | | The adapter switcher and the built-in adapters' names. |
| `model` | `{ label, pick, recommended, cached, onDevice, sizeCached, sizeDownload, size }` | | The model picker. |
| `download` | 24 keys | | The on-device model: offer, download, load, failure. |
| `tool` | `{ running, awaitingConfirmation, awaitingAnswer, done, failed, cancelled, confirmOnPage, showOnPage, confirm, decline, confirmLabel, declineLabel, agent, … }` | | A tool call's card; each state is a function of `{tool}`; Confirm and Decline, and their accessible names (`{tool}`, `{prompt}`). |
| `reasoning` | `{ thinking, show, hide, thoughtFor, thoughtBriefly }` | | The thoughts row's title: thinking, then how long (`{seconds}`, plural); show / hide in a restored conversation. |
| `step` | `{ running, done, failed, cancelled, declined, awaitingConfirmation, awaitingAnswer, waitingForYou, agentRunning, agentDone, agentFailed, agentCancelled, error, showMore, showLess }` | | A tool row's title per state (`{tool}`, or `{agent}` for a sub-agent), a failed result's header, and the clamp toggle of a long result. |
| `code` | `{ copy, copied }` | | A code block's copy button. |
| `subagent`, `steps` | | | For custom parts and announcers. |
| `errors` | `Record<ChatErrorCode, string>` | | One text per [error code](./chat-error-codes.md). |
| `retry` | `string` | `"Try again"` | The error's button. |
| `live` | `{ thinking, answered, toolStarted, waitingForYou, waitingToConfirm }` | | Screen-reader announcements. |
| `conversation` | `{ label, working, jumpToLatest, newMessages, stopped, … }` | | The message list. |
| `status` | `{ connecting, needsDownload, notReady }` | | The line above the composer while the adapter gets ready. |
| `suggestions` | `{ label, fallback }` | | The starter prompts' list, and the one built-in prompt. |
| `resize` | `string` | `"Resize the assistant"` | The docked panel's resize handle. |
| `restore` | `{ button, hint, untitled, confirm, confirmQuestion, cancel, done }` | | Restore to before a message (0.4.0). |
| `voice` | `{ mic: { start, preparing, stop, stopping, started, stopped, discarded }, languageUnsupported, download: { offer, privacy, fallbackModel }, read: { start, preparing, stop, started, stopped, generated, unsupported, offer, privacy } }` | | Dictation: the microphone button's names per state and what it announces, the language it lacks (`{model}`, `{language}`), and the speech model's download offer. See [Voice input](../../../more/voice-input.mdx). `read`: read-aloud's button names per state, what it announces, the tooltip that says the voice is generated, the language no voice speaks (`{language}`), and the on-device voice's download offer (`{size}`). See [Read replies aloud](../../../more/read-aloud.mdx). |
| `trace` | 14 keys | | The [registry blocks](../../../more/shadcn-chat-blocks.mdx)' trace lines. |

### Every key

| Key | English |
|---|---|
| `title` | "Assistant" |
| `launcher.open` | a function: "Open {title}", the title in lower case |
| `launcher.close` | a function: "Close {title}", the title in lower case |
| `header.close` | "Close assistant" |
| `header.newChat` | "New chat" |
| `composer.placeholder` | "Ask about this page" |
| `composer.send` | "Send" |
| `composer.stop` | "Stop" |
| `composer.label` | "Message the assistant" |
| `empty.title` | (empty: not shown) |
| `empty.hint` | "Ask me to do something on this page. You'll see each step happen, and anything that orders, books or deletes waits for your click." |
| `adapter.label` | "Who answers" |
| `adapter.server` | "Cloud" |
| `adapter.serverNamed` | "{model} (cloud)" |
| `adapter.onDevice` | "On this device" |
| `adapter.unavailable` | "Not available here" |
| `model.label` | "Model" |
| `model.pick` | "Choose a model" |
| `model.recommended` | "{model} (recommended)" |
| `model.cached` | "{model} · on this device" |
| `model.onDevice` | "On this device" |
| `model.sizeCached` | "{size}, on this device" |
| `model.sizeDownload` | "{size} download" |
| `model.size` | "{formatted}" |
| `download.offer` | "Run the assistant on this device" |
| `download.size` | "Downloads {size} once." |
| `download.sizeUnknown` | "Needs a one-time download." |
| `download.privacy` | "Nothing you type leaves your browser." |
| `download.start` | "Download" |
| `download.notNow` | "Not now" |
| `download.useOther` | "Use {adapter} instead" |
| `download.otherFallback` | "another assistant" |
| `download.title` | "Downloading the model…" |
| `download.loadingTitle` | "Loading the model from this device…" |
| `download.starting` | "Starting the model on this device…" |
| `download.firstStart` | "The first start can take a few minutes." |
| `download.alreadyHere` | "Nothing to download: the files are already here." |
| `download.downloading` | "Downloading the model… {formatted}" |
| `download.loading` | "Loading the model… {formatted}" |
| `download.progress` | "{formatted}" |
| `download.progressBytes` | "{formatted} · {done} of {total}" |
| `download.label` | "Model download" |
| `download.loadingLabel` | "Model loading" |
| `download.cancel` | "Cancel" |
| `download.failed` | "The download didn't finish" |
| `download.loadFailed` | "The model couldn't load" |
| `download.retry` | "Try again" |
| `download.ready` | "The model is ready." |
| `tool.running` | "Working" |
| `tool.awaitingConfirmation` | "Waiting for you" |
| `tool.awaitingAnswer` | "Waiting for your answer" |
| `tool.done` | "Done" |
| `tool.failed` | "Failed" |
| `tool.cancelled` | "Cancelled" |
| `tool.confirmOnPage` | "Confirm on the page to continue." |
| `tool.showOnPage` | "Show on page" |
| `tool.confirm` | "Confirm" |
| `tool.decline` | "Decline" |
| `tool.confirmLabel` | "Confirm {tool}: {prompt}" |
| `tool.declineLabel` | "Decline {tool}: {prompt}" |
| `tool.agent` | "{agent} agent" |
| `tool.input` | "Input" |
| `tool.output` | "Result" |
| `tool.showDetails` | "Show details" |
| `tool.hideDetails` | "Hide details" |
| `tool.hidden` | "hidden" |
| `ui.confirm` | "Confirm" |
| `ui.decline` | "Decline" |
| `ui.submit` | "Submit" |
| `ui.skip` | "Not now" |
| `ui.choose` | "Choose…" |
| `ui.required` | "required" |
| `ui.fieldRequired` | "Fill in this field." |
| `ui.invalidEmail` | "Enter an email address, like name@example.com." |
| `ui.invalidNumber` | "Enter a number." |
| `ui.pickOne` | "Pick at least one option." |
| `ui.yes` | "Yes" |
| `ui.no` | "No" |
| `ui.answered` | "Your answer: {answer}" |
| `ui.confirmed` | "You confirmed." |
| `ui.declined` | "You declined." |
| `ui.dismissed` | "Skipped: you moved on without answering." |
| `ui.untitled` | "From the assistant" |
| `ui.opensInNewTab` | "opens in a new tab" |
| `ui.tone.info` | "Note" |
| `ui.tone.success` | "Done" |
| `ui.tone.warning` | "Warning" |
| `ui.tone.error` | "Problem" |
| `subagent.working` | "The {agent} agent is working" |
| `subagent.finished` | "The {agent} agent finished" |
| `reasoning.thinking` | "Thinking" |
| `reasoning.show` | "Show reasoning" |
| `reasoning.hide` | "Hide reasoning" |
| `reasoning.thoughtFor` | "{seconds, plural, one {Thought for # second} other {Thought for # seconds}}" |
| `reasoning.thoughtBriefly` | "Thought for a moment" |
| `step.running` | "Running {tool}" |
| `step.done` | "Ran {tool}" |
| `step.failed` | "{tool} failed" |
| `step.cancelled` | "{tool} was cancelled" |
| `step.declined` | "You declined {tool}" |
| `step.awaitingConfirmation` | "{tool} is waiting for you to confirm" |
| `step.awaitingAnswer` | "{tool} is waiting for your answer" |
| `step.waitingForYou` | "{tool} is waiting for you on the page" |
| `step.agentRunning` | "The {agent} agent is working" |
| `step.agentDone` | "The {agent} agent finished" |
| `step.agentFailed` | "The {agent} agent failed" |
| `step.agentCancelled` | "The {agent} agent was cancelled" |
| `step.error` | "Error" |
| `step.showMore` | "Show all" |
| `step.showLess` | "Show less" |
| `code.copy` | "Copy" |
| `code.copied` | "Copied" |
| `steps` | "{count, plural, one {# step} other {# steps}}" |
| `errors.chat_disabled` | "Chat isn't configured on this site." |
| `errors.rate_limited` | "You're sending messages too fast. Try again in a minute." |
| `errors.daily_limit` | "This demo has reached its daily limit. Try again tomorrow, or try the on-device assistant." |
| `errors.bad_request` | "The assistant couldn't read this conversation. Start a new chat." |
| `errors.network` | "Couldn't reach the assistant. Check your connection and try again." |
| `errors.session` | "Couldn't start a chat session. Reload the page and try again." |
| `errors.busy` | "The assistant is busy. Try again in a moment." |
| `errors.provider_auth` | "The AI provider rejected the server's API key, so the assistant can't answer right now." |
| `errors.model_unavailable` | "The AI provider doesn't offer the model this site is set to use." |
| `errors.provider_limit` | "The AI provider account has reached its usage limit, so the assistant can't answer right now." |
| `errors.request_too_large` | "This conversation is too large for the AI provider. Start a new conversation or try again in a moment." |
| `errors.max_steps` | "The assistant stopped at its step limit before finishing. Try again to let it continue." |
| `errors.aborted` | "The agent run was aborted." |
| `errors.run_failed` | "The agent run failed." |
| `errors.microphone_blocked` | "Microphone access is blocked. Allow it in the browser's site settings, then try again." |
| `errors.microphone_missing` | "No microphone was found. Connect one and try again." |
| `errors.microphone_insecure` | "Dictation needs a secure page (https)." |
| `errors.microphone_failed` | "The microphone couldn't start. Try again." |
| `errors.voice_not_configured` | "Voice isn't set up on this site." |
| `errors.voice_language_unsupported` | "Dictation doesn't support this language here." |
| `errors.voice_needs_webgpu` | "This speech model needs WebGPU, which this browser doesn't have." |
| `errors.voice_unavailable` | "Speech recognition isn't available in this browser." |
| `errors.voice_limit` | "That was too long to transcribe at once. Pause between sentences." |
| `errors.voice_not_heard` | "I didn't catch anything. Speak a little louder or closer to the microphone." |
| `errors.voice_failed` | "Voice failed. Try again." |
| `errors.speech_language` | "No voice here can read this language aloud." |
| `errors.speech_too_long` | "That passage is too long to read aloud at once." |
| `errors.speech_failed` | "The reply couldn't be read aloud. Try again." |
| `errors.unknown` | "Something went wrong. Try again." |
| `retry` | "Try again" |
| `live.thinking` | "The assistant is working" |
| `live.answered` | "The assistant answered" |
| `live.toolStarted` | "Working: {tool}" |
| `live.waitingForYou` | "Waiting for you: {tool}. Confirm on the page to continue." |
| `live.waitingToConfirm` | "Waiting for you: {tool}. Confirm or decline here or on the page." |
| `conversation.label` | "Conversation" |
| `conversation.working` | "The assistant is working" |
| `conversation.jumpToLatest` | "Jump to latest" |
| `conversation.newMessages` | "New messages" |
| `conversation.stopped` | "Stopped" |
| `status.connecting` | "Connecting to the assistant…" |
| `status.needsDownload` | "Download the model to start." |
| `status.notReady` | "The model isn't ready yet." |
| `trace.running` | "Running {tool}…" |
| `trace.waiting` | "Waiting for you: {tool}" |
| `trace.done` | "Ran {tool}" |
| `trace.doneNote` | "done" |
| `trace.cancelled` | "Cancelled {tool}" |
| `trace.failed` | "Failed to run {tool}" |
| `trace.confirmTitle` | "Waiting for your confirmation" |
| `trace.confirmFallback` | "{tool}: click to confirm." |
| `trace.agentRunning` | "Running the {agent} agent…" |
| `trace.agentDone` | "Ran the {agent} agent" |
| `trace.agentCancelled` | "Cancelled the {agent} agent" |
| `trace.agentFailed` | "The {agent} agent failed" |
| `trace.agentBadge` | "agent" |
| `trace.thought` | "Thought" |
| `suggestions.label` | "Suggestions" |
| `suggestions.fallback` | "What can you do on this page?" |
| `resize` | "Resize the assistant" |
| `restore.button` | "Restore to before: {message}" |
| `restore.hint` | "Restore to before this message" |
| `restore.untitled` | "Message" |
| `restore.confirm` | "Remove this turn and everything after" |
| `restore.confirmQuestion` | "Remove this turn and everything after?" |
| `restore.cancel` | "Cancel" |
| `restore.done` | "Restored — edit and send again." |
| `voice.mic.start` | "Dictate" |
| `voice.mic.preparing` | "Starting the microphone…" |
| `voice.mic.stop` | "Stop dictating" |
| `voice.mic.stopping` | "Finishing the last words…" |
| `voice.mic.started` | "Listening…" |
| `voice.mic.stopped` | "Stopped listening." |
| `voice.mic.discarded` | "Dictation discarded." |
| `voice.mic.discard` | "Discard dictation" |
| `voice.languageUnsupported` | "{model} doesn't support {language}." |
| `voice.download.offer` | "Download {model} to dictate" |
| `voice.download.privacy` | "Speech is recognised on this device; your voice is never uploaded." |
| `voice.download.fallbackModel` | "the speech model" |
| `voice.read.start` | "Read aloud" |
| `voice.read.preparing` | "Preparing the voice…" |
| `voice.read.stop` | "Stop reading" |
| `voice.read.started` | "Reading aloud…" |
| `voice.read.stopped` | "Stopped reading." |
| `voice.read.generated` | "Generated voice" |
| `voice.read.unsupported` | "No voice can read {language} aloud here." |
| `voice.read.offer` | "Download a voice ({size}) to read replies aloud" |
| `voice.read.privacy` | "Replies are spoken on this device; their text never leaves it." |
| `voice.mode.start` | "Start voice mode" |
| `voice.mode.end` | "End voice mode" |
| `voice.mode.mute` | "Mute microphone" |
| `voice.mode.unmute` | "Unmute microphone" |
| `voice.mode.state.connecting` | "Connecting…" |
| `voice.mode.state.listening` | "Listening" |
| `voice.mode.state.thinking` | "Thinking…" |
| `voice.mode.state.speaking` | "Speaking" |
| `voice.mode.state.muted` | "Muted" |
| `voice.mode.ended.user` | "Voice mode ended." |
| `voice.mode.ended.idle` | "Voice mode ended after a minute of silence." |
| `voice.mode.ended.max-duration` | "Voice mode ended: it reached its time limit." |
| `voice.mode.ended.disconnected` | "Voice mode ended: the connection dropped." |
| `voice.mode.ended.closed` | "Voice mode ended: the conversation changed." |
| `voice.mode.ended.error` | "Voice mode stopped: {reason}" |
| `voice.mode.unheard` | "(I couldn't make that out.)" |
| `voice.mode.needsClick` | "{tool} is waiting for you. Click Confirm on the page or in the chat; I can't confirm it by voice." |
| `voice.mode.download.offer` | "Voice mode needs to download {models} once." |
| `voice.mode.download.item` | "{model} ({size})" |
| `voice.mode.download.privacy` | "Your voice and the replies stay on this device." |
| `voice.mode.download.fallbackModels` | "its speech models" |
| `voice.mode.cutShort` | "Cut short" |
| `voice.device.label` | "Microphone: {device}" |
| `voice.device.menu` | "Microphones" |
| `voice.device.default` | "Default microphone" |
| `voice.device.unnamed` | "Microphone {number}" |
| `quote.button` | "Quote in chat" |
| `quote.list` | "Quoted passages" |
| `quote.remove` | "Remove quote: {quote}" |
| `quote.shortened` | "Shortened" |
| `quote.added` | "Quote added." |
| `quote.removed` | "Quote removed." |
| `quote.limit` | "You can quote up to {max} passages in one message." |
| `quote.duplicate` | "That passage is already quoted." |

## Returns

`en` is a complete `ChatMessages`. `MessageKey` is the union of every dotted path (`"composer.send"`,
`"errors.network"`), what [`createTranslator`](./create-translator.md)'s `t` takes.

## Notes

- **Placeholders.** `{name}` is replaced by the value the chat supplies (`{tool}`, `{title}`, `{size}`, `{formatted}`…);
  a number is formatted for the locale. A placeholder with no value becomes empty, never `undefined`.
- **Plurals.** `{count, plural, zero {…} one {…} two {…} few {…} many {…} other {…}}` picks the form by the locale's
  plural rules (`Intl.PluralRules`); `=0 {…}` matches an exact number first, and `#` is the localized number.
  Malformed plural syntax (no `other`, a missing brace) is shown as written, never thrown.
- **Functions.** `Message<V>` is a string or `(values: V) => string`, for word order a template cannot express. A
  function that throws, or returns something other than a string, shows the English text and logs a warning; the
  chat keeps working.
- **Shipped locales.** Arabic and Spanish are separate entries: [`@webmcp-agents/client/chat`, `/es`](./locales.md).
- **What is not here.** The model's and the person's words, tool names, a tool's own result and prompt, an adapter's own
  label and the page's suggestions are data, shown as they are. Text the server writes for the model is its own, in
  English: only the model reads it.

## See also

- [`createTranslator`](./create-translator.md), to read the catalog in your own UI
- [`defineChatMessages`](./define-chat-messages.md)
- [Locales](./locales.md)
- [Chat error codes](./chat-error-codes.md)
