---
description: "Show label and value pairs in the chat: an order's status, a booking's summary."
---

# `show_details`

Show label and value pairs in the chat: an order's status, a booking's summary. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `show_details`,
and the chat renders it in the thread. It asks nothing: the call answers at once, and the component stays in the thread.

## Import

```ts
import { showDetails } from "@webmcp-agents/client/ui";
import type { ShowDetailsInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[showDetails]} />
```

The model calls it with:

```json
{ "title": "Order 1014", "items": [{ "label": "Status", "value": "Shipped" }] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` (≤ 200) | — | Above the pairs. |
| `items` | `{ label, value }[]` (1–30) | required | Rendered as a description list (`dl`). |

## Answer

`{ outcome: "shown" }`.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- `ShowDetailsInput` types the input above.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
