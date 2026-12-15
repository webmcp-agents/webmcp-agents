---
description: "Opens, closes and toggles the page's chat from any component: a header button, a menu item, a shortcut."
---

# `useChatPanel`

Opens, closes and toggles the page's [`<AgentChat>`](./agent-chat.md) from any component: a header button, a menu item, a keyboard shortcut. Pair it with `<AgentChat launcher={false} />` to drop the chat's own button in the corner, or keep both: the launcher and the hook drive one state.

## Import

```ts
import { useChatPanel } from "@webmcp-agents/client/chat";
import type { ChatPanel } from "@webmcp-agents/client/chat";
```

## Example

A button in the app's header opens the chat, which has no launcher of its own.

<include meta='title="components/ask-button.tsx"'>/_examples/shared/reference/client/chat/use-chat-panel.tsx</include>

## Options

`useChatPanel()` takes none.

## Returns

A `ChatPanel`:

| Name | Type | Description |
|---|---|---|
| `mounted` | `boolean` | Whether an `<AgentChat>` is mounted. Before it mounts, and after it unmounts, the functions do nothing. |
| `open` | `boolean` | Whether the panel is open. |
| `setOpen(open)` | `(open: boolean) => void` | Open (`true`) or close (`false`) the panel. |
| `toggle()` | `() => void` | Open the panel when it is closed, close it when it is open. |

## Notes

- Opening moves focus to the message box, as the launcher does. Closing gives focus back to the chat's launcher, or, with `launcher={false}`, to the control that opened the panel.
- Escape and the panel's close button still close it, and the hook sees that.
- The open state is remembered for the tab as before (`storageKey`), whichever control changed it.
- It reads the chat mounted on the page, so it works in any component, inside the provider or outside it. With several chats mounted, it drives the one mounted last.
- Give your button `aria-expanded={chat.open}`, so a screen reader hears whether the chat is open.

## See also

- [`<AgentChat>`](./agent-chat.md) (`launcher`, `defaultOpen`)
- [Chat theming](../../../more/chat-theming.mdx), for a launcher of your own (`components.Launcher`)
