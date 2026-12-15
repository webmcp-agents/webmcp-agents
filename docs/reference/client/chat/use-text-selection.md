---
description: "Text selection for a chat of your own: the quote button's offer, the shortcut, the pending quotes with their highlight on the page, and what to announce."
---

# `useTextSelection`

What [`<AgentChat textSelection>`](./agent-chat.md) runs on, for a chat of your own (the registry's `agent-chat` block
uses it): it watches the page's selection while the chat is open, offers a quote button where the selection ends,
keeps the pending quotes as chips with the quoted passages marked on the page, and words what to announce. It never
reads a password or other sensitive field, the chat's own UI, or anything inside `[data-agent-no-quote]`.

## Import

Reference tier: a building block. `@webmcp-agents/client/chat` exports `quoteExcerpt`, `placeQuoteButton`, `libraryUIRects` and `QUOTE_HIGHLIGHT` for code that builds its own layer on the library; most apps never import it.

```ts
import {
  libraryUIRects, placeQuoteButton, QUOTE_HIGHLIGHT, quoteExcerpt, useTextSelection,
} from "@webmcp-agents/client/chat";
import type {
  PendingQuote, QuoteOffer, TextSelectionControls, TextSelectionOptions, UseTextSelectionOptions,
} from "@webmcp-agents/client/chat";
```

## Example

A chat of your own with quoting: `useTextSelection({ chat, inputRef })` turns it on, the button and the chips take the
controls as one object, and the quotes go with the next message.

<include meta='title="components/my-quoting-chat.tsx"'>/_examples/shared/reference/client/chat/use-text-selection.tsx</include>

## Options

`useTextSelection(options)` takes a `UseTextSelectionOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `chat` | `Pick<AgentChatState, "t">` | none | What [`useAgentChat()`](./use-agent-chat.md) returns: its words for the announcements and the limit note. With it, quoting is on unless `textSelection` is `false`. |
| `textSelection` | `boolean \| TextSelectionOptions` | on with `chat`, else off | `true` or `{ shortcut }` turns it on (see [`AgentChat`](./agent-chat.md)); `false` turns it off: no listener, no offer, no shortcut. |
| `open` | `boolean` | `true` | The panel is open: the listeners exist only then. Pass `false` while voice mode runs, so no button covers its controls and the shortcut stays off. |
| `inputRef` | `RefObject<HTMLTextAreaElement \| null>` | required | The message box: it takes focus once a quote is added, and after a chip is removed. |
| `t` | `Translate` | `chat.t`, else English | The chat's translate function, for the announcements and the notice. |

## Returns

A `TextSelectionControls`:

| Name | Type | Description |
|---|---|---|
| `enabled` | `boolean` | `textSelection` is on. |
| `quotes` | `readonly PendingQuote[]` | The pending quotes, in the order they were added (`id`, `text`, `shortened?`, `source?`). |
| `inputs` | `QuoteInput[]` | The quotes as `sendMessage({ text, quotes })` takes them. |
| `offer` | `QuoteOffer \| null` | Where to show the quote button (`rect` of the selection's end, `touch`, `rtl`), or `null` for none. Place it with `placeQuoteButton(offer, size, viewport?, avoid?)`, passing in `avoid` the open panel's box and `libraryUIRects(document, button)` (every other `[data-web-agents-ui]` host): it returns `{ x, y }`, or `hidden: true` when every place would cover one. On touch it stays below the selection (the system's menu is above it), pinned to the bottom edge when there is no room. |
| `quote()` | `() => void` | Add the current selection as a quote, then focus the message box. Call it from the button's click, and prevent `pointerdown` / `mousedown` on the button so the press keeps the selection. |
| `remove(id)` | `(id: string) => void` | Remove one chip, then focus the message box. |
| `onComposerKeyDown(e)` | `(e) => boolean` | Call first in the message box's keydown: Backspace at the start of an empty box removes the last chip. `true` when it handled the key. |
| `clear()` | `() => void` | Empty the chips and the page's mark (after a send, a new conversation). |
| `notice` | `string \| null` | Why the last quote was not added (the limit, a repeat), worded; show it under the chips. |
| `announcement` | `string` | What to say in a polite live region ("Quote added.", "Quote removed.", the limit). |
| `selectionPending()` | `() => boolean` | A quotable selection exists right now. Check it when the chat opens: with one, do not focus the message box (that would drop the selection before the button can offer it). |

## Notes

- The quoted passages are marked with the CSS Custom Highlight API under the name `QUOTE_HIGHLIGHT` (`"wa-quote"`).
  `chat.css` styles it; without it, add `::highlight(wa-quote) { background-color: Mark; color: inherit; }`.
- `quoteExcerpt(text)` is the start of a quote on one line, for a remove button's name (`t("quote.remove", { quote })`).
- At most 8 quotes per message, each cut to 2,000 characters (marked `shortened`); the server refuses more.
- Text inside an element with the `data-agent-no-quote` attribute is never offered or quoted.
- The shortcut is `Alt+Shift+Q` when `TextSelectionOptions.shortcut` is not set (`false` removes it).
- A `PendingQuote` is a `QuoteInput` plus its chip's `id`, stable for the chip's lifetime (the key, and what `remove` takes).

## See also

- [Quote the page](../../../more/text-selection.mdx)
- [`useAgentChat`](./use-agent-chat.md)
- [`QuoteButton`](./quote-button.md), [`QuoteChip`](./quote-chip.md)
- [Chat parts](./chat-parts.md) (`quoteButton`, `quotes`, `quoteChip`…)
