---
description: "Trusted input in a browser-mode test: confirm on the page or in the chat, decline, moveOn, scroll, click, type."
---

# `user`

The `user` fixture: the person at the page, as trusted input (Playwright through `vitest/browser`). The cursor yields to the person and a confirmation goes on only for them, and both look at `isTrusted`: a `dispatchEvent` never counts.

## Import

```ts
import { test } from "@webmcp-agents/core/testing";
import type { SelectOptions } from "@webmcp-agents/core/testing";

test("…", async ({ user }) => {});
```

## Example

<include meta='title="confirmation.browser.test.tsx"'>/_examples/testing/confirmation.browser.test.tsx</include>

## Options

The `FakeUser`'s methods. `fakeUser()` builds one outside the fixture.

| Name | Type | Default | Description |
|---|---|---|---|
| `confirm` | `(name?: string) => Promise<void>` | — | Click the control a confirmation waits on (`[data-agent-active]`), or the button or link named `name`. |
| `confirmInChat` | `(tool: string) => Promise<void>` | — | Click the chat's Confirm for the parked call of `tool` (its id): the visible button inside library UI with `data-web-agents-confirm="<tool>"`, from `<AgentChat>`, a custom `ToolCard` or the registry block. Waits up to 2 s for it, then throws a sentence. The call continues as on a page click. |
| `declineInChat` | `(tool: string) => Promise<void>` | — | The same for Decline (`data-web-agents-decline`): the call answers `Error [cancelled]` and the tool does not run. |
| `answer` | `(component: string, value?: unknown) => Promise<void>` | `true` | Answer the [UI catalog](../../client/ui/chat-ui-catalog.md) component `component` (its id) waiting in the chat, as the person, with trusted clicks and typing: `true` / `false` press the component's accept / decline button (`ask_confirmation`), another string a button whose `data-answer` is that value (a card's action, a list item) or else the option with that id (`ask_choice`), an array checks those options, an object fills fields by name (`ask_form`); then it presses Submit where there is one. Waits up to 2 s for the component, then throws a sentence; it also throws when the value is not there. |
| `moveOn` | `() => Promise<void>` | — | A click away from every control: cancels a waiting confirmation. |
| `scroll` | `(deltaY?: number) => Promise<void>` | `200` | Scroll with the mouse wheel. |
| `click` | `(target) => Promise<void>` | — | Click an element or a locator. |
| `type` | `(target, text) => Promise<void>` | — | Type into it, key by key (`{Enter}` presses Enter). |
| `select` | `(text: string, options?: SelectOptions) => Promise<void>` (`{ within?: Element; offer?: boolean }`) | `offer: true` | Select the first place `text` appears in one text node (inside `within` when given; library UI is skipped), scrolled into view, then a trusted key press so a chat with [`textSelection`](../../client/chat/agent-chat.md) reads it. Waits up to 2 s for the chat's Quote button unless `offer` is `false` (a selection the chat must refuse). Throws a sentence when the text is not on the page or no button shows. |

## Returns

A `FakeUser`.

## Notes

Browser mode only: in Node the fixture fails with a sentence saying so.

A confirmation is answered only by trusted input, so a test cannot confirm with `button.click()` or `dispatchEvent`, on the page or in the chat: use `confirm`, `confirmInChat` or `declineInChat`.

### `UserTarget`

What `click` and `type` take: an `Element`, or anything with an `element()` method (a `vitest/browser` locator).

## See also

- [`toHaveParked`](./to-have-parked.md)
- [`toHaveYielded`](./to-have-yielded.md)
