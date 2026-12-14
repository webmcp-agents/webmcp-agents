---
description: "The attribute names that let a button inside library UI confirm or decline a waiting confirm-gated tool, on the person's own click."
---

# `CONFIRM_ATTR` and `DECLINE_ATTR`

The attribute names that let a button inside library UI confirm or decline a waiting confirm-gated tool, on the person's own click. The chat's card uses them; a panel of your own can too. There is no function that confirms: core itself listens for the click.

Reference tier: a building block. `@webmcp-agents/core` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { CONFIRM_ATTR, DECLINE_ATTR } from "@webmcp-agents/core";
```

## Example

<include meta='title="my-confirm-panel.ts"'>/_examples/shared/reference/core/confirm-attributes.ts</include>

## Options

Two constants, not functions. Each attribute's value is the id of the tool it answers.

| Name | Type | Default | Description |
|---|---|---|---|
| `CONFIRM_ATTR` | `"data-web-agents-confirm"` | — | Put it on a button inside a [`UI_HOST_ATTR`](./ui-host-attr.md) host, set to the waiting tool's id. The person's trusted click on it continues the call as a click on the tool's control does: `execute` runs once, and no click reaches the control. |
| `DECLINE_ATTR` | `"data-web-agents-decline"` | — | The same for declining: the call answers `Error [cancelled]: "<tool>" was waiting for the user's confirmation; the user declined. Do not call it again unless they ask.`, and `execute` never runs. |

## Returns

The attribute names, typed as their string literals.

## Notes

- Only a trusted click counts (`isTrusted`): a script's `click()`, a dispatched event, or anything the agent does never confirms or declines. Enter or Space on a focused button is a trusted click.
- The button must sit inside a `[data-web-agents-ui]` host (read from the click's `composedPath()`, so a shadow root works). The same attribute in the page's own markup does nothing, and does not count as the person clicking elsewhere either.
- The value must equal the waiting tool's id. A marker that names another tool does nothing.
- A click on either marker is never "the person moved on": it neither cancels other waiting confirmations nor makes the agent's next call count as the person's own.
- While a visible `CONFIRM_ATTR` button for the tool is inside a host, the call waits up to 120 seconds (`CONFIRM_SHOWN_TIMEOUT_MS`) instead of 10 (`CONFIRM_TIMEOUT_MS`). Hide or remove the button (close the panel) and the 10 second rule comes back; the call then gives up with `needs_user` at its next check.
- Show the buttons only while the call waits: the [`park`](./on-agent-event.md) event with `confirm: true` starts the wait, and its `result`, `error` or `cancel` event ends it. In the chat, `ToolCard`'s and `useAgentChat`'s `confirmProps` / `declineProps` carry the markers and the accessible names.
- The tool's control must still be on the page: without it the call fails with [`ConfirmationUnavailableError`](./confirmation-unavailable-error.md), whatever the panel shows.

## See also

- [Ask the person](../../more/ask-the-person.mdx), the page that teaches it
- [Confirm before it runs](../../build/confirm-before-it-runs.mdx)
- [`UI_HOST_ATTR`](./ui-host-attr.md)
- [`onAgentEvent`](./on-agent-event.md)
