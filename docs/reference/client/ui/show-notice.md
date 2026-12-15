---
description: "Show a short notice in the chat: a note, a success, a warning or a problem."
---

# `show_notice`

Show a short notice in the chat: a note, a success, a warning or a problem. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `show_notice`,
and the chat renders it in the thread. It asks nothing: the call answers at once, and the component stays in the thread.

## Import

```ts
import { showNotice } from "@webmcp-agents/client/ui";
import type { ShowNoticeInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[showNotice]} />
```

The model calls it with:

```json
{ "tone": "warning", "title": "Low stock", "text": "Only two blue mugs left." }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `text` | `string` (1–1000) | required | The notice. |
| `title` | `string` (≤ 120) | — | A heading. |
| `tone` | `"info" \| "success" \| "warning" \| "error"` | `"info"` | Its look (`data-tone`) and icon; screen readers hear the catalog's `ui.tone.*` word first. |

## Answer

`{ outcome: "shown" }`.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- The tone is never colour alone: each has its icon (info, a check, an alert sign) and its word. An `error` is announced at once (`role="alert"`), the others politely (`role="status"`).
- `ShowNoticeInput` types the input above.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
