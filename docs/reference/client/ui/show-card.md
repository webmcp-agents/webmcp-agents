---
description: "Show one thing in the chat as a card: a title, an image, text, facts, and up to four actions."
---

# `show_card`

Show one thing in the chat as a card: a title, an image, text, facts, and up to four actions. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `show_card`,
and the chat renders it in the thread. It asks nothing: the call answers at once, and the component stays in the thread. With `actions` it waits for one of them to be picked instead.

## Import

```ts
import { showCard } from "@webmcp-agents/client/ui";
import type { CardAction, ShowCardInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[showCard]} />
```

The model calls it with:

```json
{ "title": "Blue mug", "subtitle": "Stoneware", "facts": [{ "label": "Price", "value": "$12" }], "actions": [{ "id": "add", "label": "Add to cart", "primary": true }] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` (1–200) | required | The card's title. |
| `subtitle` | `string` (≤ 200) | — | Under the title. |
| `body` | `string` (≤ 2000) | — | Text; blank lines split paragraphs. |
| `image`, `imageAlt` | `string` | — | An https or same-origin image, and what it shows (decorative without `imageAlt`). |
| `facts` | `{ label, value }[]` (≤ 12) | — | Label and value pairs. |
| `actions` | `{ id, label, url?, primary? }[]` (≤ 4) | — | Buttons. One with a usable `url` is a link that also answers. |

## Answer

`{ outcome: "shown" }` at once without actions; with them, `{ outcome: "accept", value: "add" }` (the action's id), or `cancel` when dismissed.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- With actions: once one is picked the actions go, and the answer note names it (and takes focus when the action was focused). While the call is not ready yet, the actions are disabled buttons, never links, and a spinner shows by the title.
- `ShowCardInput` types the input above, and `CardAction` one of its `actions`.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
