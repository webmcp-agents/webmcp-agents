---
description: "Replace any part of the chat with your own component: it gets the part's props, the catalog and the translate function."
---

# `ChatComponents`

The parts of `<AgentChat>` you can replace with a component of your own, passed as
[`components`](./agent-chat.md#props). Each replacement gets what the built-in part had (the call, the message, the
actions), the catalog and its translate function, and `partProps` to spread on its root so the hooks and the
accessibility attributes stay.

## Import

```ts
import type { ChatComponents, PartProps } from "@webmcp-agents/client/chat";
```

## Example

```tsx
const ToolCard: ChatComponents["ToolCard"] = ({ partProps, call, t }) => (
  <div {...partProps} className={`my-tool ${partProps.className ?? ""}`}>
    <strong>{call.tool}</strong>
    <span>{t("tool.running", { tool: call.tool })}</span>
  </div>
);

// outside the component that renders the chat, so it is not a new type each render
<AgentChat components={{ ToolCard }} />;
```

## Props

Every component also gets `PartProps`: `partProps` (`data-wa-part`, the part's classes and `styles` entry, and its state
attributes), `messages` (the merged catalog), `t` ([`Translate`](./create-translator.md)), and `children` where the
built-in part has content.

| Name | Type | Default | Description |
|---|---|---|---|
| `Launcher` | `{ open, toggle(), busy }` | the round button | Opens and closes the panel. |
| `Header` | `{ title, titleId, close(), reset(), canReset }` | title, New chat, Close | Put `id={titleId}` on your heading: the panel is labelled by it. |
| `Message` | `{ message }` | | One message; `children` are its rendered parts. |
| `Text` | `{ text, streaming }` | paragraphs | The person's and the model's text. Never render it as HTML. |
| `ToolCard` | `{ call, part, confirmProps?, declineProps? }` | the card | `call` is a `WebAgentStep`, already [redacted](../redact-tool-call.md); `part` is the raw part; `children` is a sub-agent's nested run. `confirmProps` / `declineProps` are there only while core's confirm gate waits on the call: spread each on a button of your own and the person's click confirms or declines it (no handler to call; see [Ask the person](../../../more/ask-the-person.mdx)). |
| `Reasoning` | `{ text, streaming, durationMs? }` | not shown | The model's reasoning. `streaming` is true while it is still arriving (the last message of a run that streams); `durationMs` is how long the model thought, once known. The built-in chat shows none; pass one to show it. |
| `Suggestions` | `{ items, pick(text) }` | a list of buttons | Starter prompts. |
| `Composer` | `{ value, setValue(v), send(), stop(), busy, unavailable, inputRef, awaitingAnswer, mic?, download? }` | the message box | `unavailable` says why it is disabled (already worded), or is `null`. `awaitingAnswer`: a [UI catalog](../ui/chat-ui-catalog.md) question waits for the person; `send()` works while `busy` then (the question is dismissed and the message sent), so show Send when there is text. `mic` is the microphone button and `download` the dictation model's card, when the chat has a `transcriber`: place them. |
| `UIComponent` | `{ call }` | the component's own rendering | Wraps one [UI catalog](../ui/chat-ui-catalog.md) call; `children` is the component's rendering, `call` its `ChatUICall` (`component`, `input`, `state`, `result`, `answer`). Render `children` inside a frame of your own, or render `call` yourself. |
| `DownloadCard` | `{ status, bytes, start(), cancel(), dismiss?, useOther, otherLabel, title?, privacy? }` | the card | The on-device model's offer, progress or failure. `title` and `privacy` are set for a voice model (already worded); `dismiss` (Not now) only on a voice download's offer, and it puts focus back on the control that opened it. |
| `MicButton` | `{ state, toggle(), level(), label, hint, unavailable, message, announcement }` | the microphone | Dictation (with a `transcriber`). `state`: `idle`, `preparing`, `listening`, `stopping`; call `toggle` from the click itself (the permission prompt needs the press); poll `level()` (0–1) while listening, not under reduced motion; `hint` is the tooltip: `label`, or why dictation is off when `unavailable`; `message` says why a press failed; put `announcement` in a polite live region. |
| `VoiceControl` | `{ state, muted, toggle(), toggleMute(), level(), label, hint, stateLabel, muteLabel, unavailable, message, announcement }` | the voice button, its state and mute | Voice mode (with a `voice` engine). `state`: `idle`, `connecting`, `listening`, `thinking`, `speaking`; call `toggle` from the click itself (the microphone is asked for in it); poll `level()` (0–1) while listening, not under reduced motion; `stateLabel` is the state in words; `hint` is the Start button's tooltip: `label`, or why voice mode is off when `unavailable`; `message` says why the last session ended; put `announcement` in a polite live region. |
| `ReadAloud` | `{ message, state, toggle(), label, hint, unavailable, failure }` | the speaker button | Read-aloud (with a `speaker`), on each finished reply with text. `state`: `idle`, `preparing`, `playing`; call `toggle` from the click itself (the audio starts in that gesture); `hint` is the tooltip and says the voice is generated; `failure` says why a press failed. |
| `QuoteButton` | `{ offer, quote(), label, holdProps }` | the "Quote in chat" button | With `textSelection`. `offer.rect` is where the selection ends (`touch`, `rtl` too): place it with `placeQuoteButton`, never over the open panel. Spread `holdProps` on the button, or the press drops the selection before `quote` reads it. |
| `QuoteChip` | `{ quote, remove?, removeLabel, shortenedLabel? }` | a chip | One quote, pending (with `remove`) or sent (without). Render `quote.text` as text, never HTML; `removeLabel` names the quote it removes. |
| `ModelPicker` | `{ models, select(id), disabled }` | a native select | Shown when the adapter offers more than one model. |
| `Empty` | `{}` | the hint | `children` are the suggestions and the download card. |
| `Error` | `{ code, retry?, detail? }` | the alert | `retry` is absent when retrying cannot help (`chat_disabled`). Word it with the catalog's `errors.<code>`. `detail` is the server's explanation (a model error's status and provider message, then a suggested model id), sent by a development server only: show it as is, under the text. |
| `Icon` | `{ name, size? }` | line icons | Every icon: `chat`, `close`, `send`, `stop`, `reset`, `down`, `restore`, `check`, `cancel`, `mic`, `micOff`, `speaker`, `voice`, `hangUp`, `quote`, `chevronDown`, `chevronRight` (mirrored right to left), `spinner`, `copy`, `search`, `alert`, `info`. |
| `Restore` | `{ message, confirming, ask(), confirm(), cancel() }` | an icon chip | The restore control beside one user message; its question takes a line under the bubble. |
| `AdapterSwitcher` | `{ label, adapters, selected, select(id), disabled }` | a radio group | Shown when the chat has more than one adapter. Each of `adapters` is `{ id, label, state, unavailable?, adapter }`, `state` one of `ready`, `pending`, `off`; `unavailable` says why it cannot be picked (already worded). |
| `Working` | `{ label }` | a spinner and the label | Shown while a run works and nothing has streamed yet. `label` is already worded. |
| `JumpButton` | `{ visible, jump(), label }` | a round button | "Jump to latest", while the person has scrolled away from the newest message. |
| `ResizeHandle` | `{ side, width, min, max, label, hint, resize(width), onPointerDown, onKeyDown }` | the panel's edge | The docked panel's resize handle. Spread `onPointerDown` and `onKeyDown` on a focusable element (`role="separator"` with `aria-valuenow={width}`); `hint` says how to use it. |
| `Quotes` | `{ quotes, remove?, sent, label, notice, announcement }` | the chips | Every quote of the message box (pending, with `remove`) or of a sent message (`sent`). Render each quote's text as text; put `announcement` in a polite live region. |
| `ToolResult` | `{ call, part, text, failed, long }` | the result text | What a finished tool call answered, inside its card. `text` is already redacted; `long` is true past a few lines (offer to show more); `failed` when the call failed. |

## Notes

- **Unstyled.** `unstyled` renders no `wa-chat*` class and writes no theme variable: only the `data-wa-part` hooks, your
  `classNames` and `styles`, and every role, label and key binding (Escape still closes; the arrow keys still resize and
  switch). Do not import `chat.css` then. Screen-reader-only text stays hidden with an inline style.
- **A replacement that throws** is an error in your tree like any other: it reaches your nearest error boundary. The
  page's tools are registered by the provider, not by the chat, so they keep working.
- Define replacements outside the component that renders the chat (module scope, or a `useMemo`): a new function each
  render is a new component type, and React remounts it.

## See also

- [Chat parts](./chat-parts.md)
- [`ChatMessages`](./chat-messages.md)
- [`<AgentChat>`](./agent-chat.md)
