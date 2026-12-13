---
description: "Every element the chat renders, by name: data-wa-part hooks, state as data attributes, and a class or style per part."
---

# Chat parts

Every element `<AgentChat>` renders carries `data-wa-part` with its part name, and its state as data attributes. Use the
names to style one element from CSS, to add your classes and inline styles with
[`classNames` and `styles`](./agent-chat.md#props), or to find it in a test. `CHAT_PARTS` lists them all; `ChatPart` is
their type.

## Import

```ts
import { CHAT_PARTS } from "@webmcp-agents/chat";
import type { ChatPart } from "@webmcp-agents/chat";
```

## Example

```css
[data-wa-part="toolCard"][data-state="awaiting-confirmation"] {
  border-style: dashed;
}
[data-wa-part="message"][data-role="user"] [data-wa-part="bubble"] {
  font-weight: 500;
}
```

```tsx
<AgentChat
  classNames={{ panel: "shadow-2xl", send: "btn btn-primary" }}
  styles={{ launcher: { insetInlineEnd: 24 } }}
/>
```

## Props

The parts, and the state each one carries. A class from `classNames` is added after the built-in one (`wa-chat__*`,
kept, so selectors written for 0.4.0 still match).

| Name | Type | Default | Description |
|---|---|---|---|
| `root` | the host `<div>` | | `dir`, `lang`, `data-position`, `data-layout`, `data-theme` (from `colorScheme`). |
| `launcher` | `<button>` | | `data-open`, `data-busy` while a run streams, `aria-expanded`. |
| `panel` | `<div role="dialog">`, or `<aside>` when docked | | `data-state` (`open` / `closed`), `data-open`, `data-busy`. Docked beside the page it is a landmark (`complementary`), not a dialog. |
| `resizer` | `<div role="separator">` | | The docked panel's inner edge: focusable, `aria-valuenow` in pixels, `aria-valuetext` as a share of the window. Comes after the header in tab order. |
| `header`, `title`, `newChat`, `close` | | | The header and its icon buttons (each with a tooltip). New chat puts the focus in the message box. |
| `adapterSwitcher`, `adapterOption`, `adapterDot`, `adapterReasons` | `<div role="radiogroup">`, `<label>`, `<span>`, `<p>` | | `data-state` on an option and its dot: `ready`, `pending`, `off`. Each option holds a native radio input: one tab stop, arrow keys in the reading direction. Why an option is off is a line of text under the group (`adapterReasons`, the group's description). |
| `modelPicker`, `modelLabel`, `modelSelect`, `modelOption`, `modelMeta` | | | The model picker: a listbox select. `modelSelect` is its trigger `<button>`, each `modelOption` a `role="option"` in its popover, `modelMeta` the chosen model's brief (the picker's description). |
| `empty`, `emptyTitle`, `emptyHint` | | | The empty conversation. |
| `suggestions`, `suggestionItem`, `suggestion` | `<ul>`, `<li>`, `<button>` | | Starter prompts. |
| `scroll`, `messages` | `<div>`, `<div role="log">` | | The conversation; `data-busy` on `messages` during a run. |
| `message`, `messageBody` | | | `data-role` (`user` / `assistant`), `data-confirming` while its restore asks. Each message starts with a visually hidden "You said" or "Assistant said" (`conversation.youSaid`, `conversation.assistantSaid`). |
| `bubble`, `text` | | | A message's text; `text` is one paragraph, `dir="auto"`. |
| `reasoning` | disclosure | | The model's thoughts, one row closed by default; `data-state`: `thinking`, `done`. Your `Reasoning` component replaces it. |
| `reasoningTrigger`, `reasoningTitle`, `reasoningText` | `<button>`, `<span>`, `<div>` | | The row's button (`aria-expanded`), its title ("Thinking", then "Thought for 5 seconds"; "Show reasoning" in a restored conversation) and the thoughts. Before the first words the row is a plain "Thinking" line with no button. |
| `toolCard` | disclosure | | One tool call as a row of the trace. `data-state`: `running`, `awaiting-confirmation`, `awaiting-answer`, `done`, `error`, `cancelled` (and the 0.4.0 `data-status`); `data-agent` for a sub-agent. Closed, except while the call (or one inside its sub-agent) waits for the person. |
| `toolHead`, `toolTrigger` | `<div>`, `<button>` | | The row's head and the button that opens it (`aria-expanded`). Focus returns to `toolTrigger` when the row's Confirm or Decline disappears. |
| `toolIcon`, `toolName`, `toolState` | `<span>` | | The line: the state's icon, the title, a sentence that says what happened ("Ran Add to cart", "You declined Checkout"), and the short state word (`data-state` too; hidden from screen readers, the title says it). |
| `toolDetail` | `<div role="group">` | | What opens: the question, the arguments, a sub-agent's steps, the result. |
| `toolInput`, `toolOutput` | `<pre>` | | The arguments (a sub-agent's task) and the whole result, each in a code block with a copy button; a long result is clamped behind "Show all". Your `ToolResult` component replaces the result. Masked values show as dots, read as "hidden". |
| `toolError` | `<div>` | | The frame of a failed call's result (`toolOutput` holds the error text). |
| `copyButton` | `<button>` | | A code block's copy button. |
| `toolPrompt`, `toolPromptText`, `showOnPage` | | | While the call waits for the person: the question, then "Show on page", which scrolls to the control the cursor marked. |
| `toolActions`, `toolConfirm`, `toolDecline` | | | While core's confirm gate waits on the call: the row of Confirm and Decline, native `<button>`s described by the question. |
| `subagent`, `subagentSteps` | `<div>` | | A sub-agent's run inside its row, and its own list of steps (rows and replies). |
| `uiComponent` | `<div>` | | One [UI catalog](./chat-ui-catalog.md) call in the thread: `data-component` (its id), `data-state` (`waiting`, `answered`, `dismissed`, `shown`). |
| `uiGroup`, `uiTitle`, `uiSubtitle`, `uiText`, `uiHint`, `uiStatus`, `uiActions`, `uiButton` | | | A component's frame, its model-written title and text, a hint, the line that says how it ended (`role="status"`, `data-outcome`), and its buttons (`data-answer` names what a button answers). |
| `uiOptions`, `uiOption`, `uiOptionLabel`, `uiOptionHint` | `<fieldset>`, `<label>` | | `ask_choice`'s options. |
| `uiFields`, `uiField`, `uiLabel`, `uiRequired`, `uiInput`, `uiSelectOption`, `uiError` | | | `ask_form`'s fields (`data-type`, `data-invalid` on `uiField`) and their errors. |
| `uiList`, `uiItem`, `uiItemButton`, `uiItemTitle`, `uiItemText`, `uiItemMeta`, `uiLink`, `uiImage` | | | `show_list`'s items (`data-chosen` on the picked one), links and images. |
| `uiTableScroll`, `uiTable`, `uiTableHead`, `uiTableBody`, `uiRow`, `uiHeader`, `uiCell` | | | `show_table` (`data-align` on a header and its cells). |
| `uiDetails`, `uiDetail`, `uiTerm`, `uiValue` | `<dl>` | | Label and value pairs (`show_details`, a card's facts). |
| `uiNotice` | | | `show_notice`; `data-tone`: `info`, `success`, `warning`, `error`. |
| `working`, `workingSpinner`, `workingDot`, `workingLabel` | | | The "working" indicator (`role="status"`): a spinner and its label. Replace it with `components.Working`. |
| `jumpToLatest` | `<button>` | | Shown when you scrolled up and something new arrived, or you are more than a screen from the end. Pressing it puts the focus on the conversation. Replace it with `components.JumpButton`. |
| `restore`, `restoreAsk`, `restoreActions`, `restoreConfirm`, `restoreCancel` | | | Restore to before a message; `data-state` on `restore`: `idle` / `confirming`. |
| `restored` | `<p role="status">` | | The note after a restore. |
| `downloadCard`, `downloadTitle`, `downloadText`, `downloadMeta`, `downloadActions`, `downloadButton` | | | The on-device model; `data-state` on the card (`needs-download`, `downloading`, `loading`, `error`), `data-action` on a button (`start`, `retry`, `cancel`, `use-other`, and `dismiss`: Not now, on a voice download's offer). |
| `progress`, `progressBar` | `<div role="progressbar">`, `<span>` | | Download or load progress, with its value in words (`aria-valuetext`). |
| `error`, `errorText`, `errorDetail`, `retry` | `<div role="alert">`, `<p>` | | The last run's failure; `data-state` is its [code](./chat-error-codes.md). `errorDetail` is the server's explanation under the text (a development server only), selectable. |
| `composer`, `field`, `input`, `send`, `stop`, `status` | | | The message box; `data-busy` on `composer`; `status` says why it cannot send. While the chat is not ready, `input` is read-only and `aria-disabled` (never `disabled`, so it can still be reached to hear why) and the reason is its placeholder; `send` is `aria-disabled` while there is nothing to send. |
| `announcer` | `<p aria-live="polite">` | | The chat's one live region: a tool waiting for you, the finished reply once (not each streamed word), read-aloud starting and stopping. The conversation itself is not a live region. |
| `tooltip`, `overlays` | `<div role="tooltip">`, `<div>` | | An icon button's name shown on hover or focus; the full-viewport layer (inside the root, after the panel, `pointer-events: none` except on what it holds) that tooltips and the model list's popover render into. Not rendered with `unstyled`, where overlays render into the root. |
| `icon` | `<svg>` | | `data-icon` is its name. The drawing inside belongs to the icon. |
| `mic`, `micButton`, `micLevel`, `micStatus` | `<span>`, `<button>`, `<span>`, `<span role="alert">` | | Dictation: the wrapper and the button (`data-state`: `idle`, `preparing`, `listening`, `stopping`; one name, `aria-pressed` while it listens), the level ring (`--wa-chat-mic-level`, 0–1), and why a press failed. |
| `voice`, `voiceButton`, `voiceLevel`, `voiceWave`, `voiceState`, `voiceMute`, `voiceStatus` | `<span>`, `<button>`, `<span>`, `<span>`, `<span>`, `<button>`, `<span role="alert">` | | Voice mode: the wrapper (`data-state`, `data-muted`; `data-active` while a session runs, when it fills the composer's row in place of the message box), the button (Start; while a session runs, End at the row's end; `data-state`: `idle`, `connecting`, `listening`, `thinking`, `speaking`; never `aria-pressed`), the level (`--wa-chat-mic-level`, 0–1: while a session runs, the orb, `data-level` when it follows a level: the person's voice while listening, the agent's while it speaks), the orb's five wave bars (`--wa-chat-wave-i`), the state in words, mute (one name, `aria-pressed` while muted), and why the last session ended. |
| `cutShort` | `<span>` | | Under a reply the person talked over in voice mode ("Cut short"; the message carries `data-interrupted`), or stopped with Stop ("Stopped", `data-reason="stopped"`, until the next turn; not kept across a reload). |
| `quoteButton` | `<button popover="manual">` | | The "Quote in chat" button at the end of a selection (`textSelection`); `data-touch` for a touch selection. In the top layer, so it is not inside the panel. |
| `quotes`, `quoteChip`, `quoteText`, `quoteShortened`, `quoteRemove` | `<ul>`, `<li>`, `<span>`, `<span>`, `<button>` | | Quotes above the message box, and above the person's words on a sent message (`data-sent` on its chips); `data-shortened` on a chip the chat cut to 2,000 characters. |
| `quoteNotice` | `<p>` | | Why the last quote was not added (the limit, a repeat). |
| `readAloud`, `readAloudButton`, `readAloudStatus` | `<span>`, `<button>`, `<span role="alert">` | | Read-aloud, under a finished reply: the wrapper and the button (`data-state`: `idle`, `preparing`, `playing`; one name, `aria-pressed` while it reads), and why a press failed. |

## Notes

- `styles` sets inline styles on a part (the root's go on the host element). A number is pixels, as in React.
- The registry blocks write the same part names, and their `classNames` take the same keys
  ([Use your shadcn components](../../more/shadcn-chat-blocks.mdx)).
- To replace a part with your own component, see [`ChatComponents`](./chat-components.md).

## See also

- [`ChatComponents`](./chat-components.md)
- [`ChatTheme`](./chat-theme.md)
- [`<AgentChat>`](./agent-chat.md)
