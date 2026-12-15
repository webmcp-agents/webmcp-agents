---
description: "The chat's built-in UI components: three that ask the person (a confirmation, a choice, a form) and five that show (a list, a card, a table, details, a notice)."
---

# The UI catalog

The components the model can show in `<AgentChat>`'s thread, from `@webmcp-agents/client/ui`. Pass them to the chat's
[`ui`](../chat/agent-chat.md#props): `catalog` holds all eight, or list the ones the assistant needs. Nothing from this
entry reaches a page that does not import it.

## Import

Reference tier: a building block. `@webmcp-agents/client/ui` exports `safeUrl` and `FORM_FIELD_TYPES` for code that builds its own layer on the library; most apps never import it.

```ts
import { catalog, askChoice, showCard, createChatCatalog, safeUrl } from "@webmcp-agents/client/ui";
import type { SafeUrl } from "@webmcp-agents/client/ui";
```

## Example

<include meta='title="chat.tsx"'>/_examples/chat/ui-subset.tsx</include>

## Options

`createChatCatalog(components)` checks a list of components and returns it, each component keeping its own type by
position; the chat's `ui` also takes a plain array (`ChatCatalog` is any list of components).

`catalog` is that list for the eight built-ins, and it also has each of them under its name, so an editor lists them
after `catalog.`: `ui={[catalog.askChoice, catalog.showCard]}`, or `ui={[...catalog, showSeatMap]}` to add your own.
`ui` also takes an object of components by name (`ChatCatalogMap`), where an editor offers the built-in names and
checks that each holds its own component: `ui={{ askChoice, showCard, showSeatMap }}`, or
`ui={{ ...catalog, showSeatMap }}`. The names only label the entries (the model sees each component's `id`), and the
components are offered in the order written. Taking components from `catalog` ships all eight; the named imports
(`import { askChoice }`) ship only what you import.

| Name | Type | Default | Description |
|---|---|---|---|
| `components` | `ChatComponent[]` | required | Built-ins and your own from [`defineChatComponent`](./define-chat-component.md). Two with the same `id` throw. |

The built-ins:

| Export | Tool | Asks | What |
|---|---|---|---|
| `askConfirmation` | [`ask_confirmation`](./ask-confirmation.md) | yes | A yes-or-no question with two buttons. |
| `askChoice` | [`ask_choice`](./ask-choice.md) | yes | One option, or several, from a list. |
| `askForm` | [`ask_form`](./ask-form.md) | yes | A few fields: text, number, yes/no, choice, date, email. |
| `showList` | [`show_list`](./show-list.md) | when `selectable` | Items with links and thumbnails. |
| `showCard` | [`show_card`](./show-card.md) | when it has `actions` | One thing: image, text, facts, actions. |
| `showTable` | [`show_table`](./show-table.md) | no | Rows and columns. |
| `showDetails` | [`show_details`](./show-details.md) | no | Label and value pairs. |
| `showNotice` | [`show_notice`](./show-notice.md) | no | A note, success, warning or problem. |

## Returns

The answer of an asking component reaches the model as the tool's result: a sentence in its text ("The user
answered. Answer: …", "The user declined.", "The user did not answer: …") and `{ outcome, value | values }` in
`structuredContent`, `outcome` being `accept`, `decline` or `cancel`. A component that only shows answers
`{ outcome: "shown" }` at once.

## Notes

- Each component is a tool the model sees: it goes through the agent's `tools` filter and counts toward the request's
  tool limit. A page tool with the same name wins.
- They render the model's words as text only, use a link or an image only for an https or same-origin URL, and never
  carry core's confirm markers: answering one runs nothing on the page.
- Their strings are the catalog's `ui.*` entries ([`ChatMessages`](../chat/chat-messages.md)), their elements carry `ui*`
  [parts](../chat/chat-parts.md), and `components.UIComponent` wraps each ([`ChatComponents`](../chat/chat-components.md)).
- `FORM_FIELD_TYPES` lists `ask_form`'s field types; `safeUrl(url)` is the URL rule, for your own components.
- `safeUrl(url)` returns a `SafeUrl` (`{ href, external }`: a same-origin URL as a path, `external` opens in a new tab) for an `http:`/`https:` URL without credentials, at most 2,048 characters; anything else is `undefined`.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
