---
description: "A reply's speaker button with its own download card for the on-device voice, and readAloudProps for a button of your own."
---

# `ReadAloud`

The chat's speaker button on one finished reply, for one [`useReadAloud`](./use-read-aloud.md): one accessible name
("Read aloud") with `aria-pressed` while it reads, the tooltip says what a press does and that the voice is generated, and a failure shows in
the page's language with the button left usable. When this reply's press offers the voice's download, its card shows
under the button.

## Import

```ts
import { ReadAloud, readAloudProps, useReadAloud } from "@webmcp-agents/client/chat";
import type { ReadAloudProps } from "@webmcp-agents/client/chat";
```

## Example

One button per reply that can be read ([`useReadAloud`](./use-read-aloud.md)'s example):

<include meta='title="components/my-thread.tsx" {27-29}'>/_examples/shared/reference/client/chat/use-read-aloud.tsx</include>

A button of your own takes its words from `readAloudProps(read, { message, t: chat.t })`.

## Props

`<ReadAloud>`:

| Name | Type | Default | Description |
|---|---|---|---|
| `read` | `ReadAloudControls` | required | What `useReadAloud` returns: the state and the language come from it. |
| `message` | `AgentMessage` | required | The reply this button reads. Render it only for an assistant message with text to read (a non-blank text part; a reply of tool calls alone has none). |
| `language` | `string` | `read.language` | The language read in (BCP 47), named in the message when the speaker lacks it. |
| `downloadCard` | `boolean` | `true` | Show the voice's download card under the button when this reply's press offered it (`read.offeredFor`). `false` where the card is placed elsewhere (`<AgentChat>` shows one under the conversation). |

### `ReadAloudProps`

What the built-in button renders from, and what `components.ReadAloud` gets (with `PartProps`):

| Name | Type | Default | Description |
|---|---|---|---|
| `message` | `AgentMessage` | — | The message the button reads. |
| `state` | `ReadAloudState` | — | This message's state: `idle`, `preparing` or `playing`. |
| `toggle()` | `() => void` | — | The press: read this message (stopping any other), or stop it. Call it from the click itself. |
| `label` | `string` | — | The accessible name for the state ("Read aloud", "Stop reading"), in the page's language. |
| `hint` | `string` | — | The tooltip: the label and that the voice is generated. |
| `unavailable` | `boolean` | — | The speaker cannot read here (a language it lacks, an endpoint not set up): render `aria-disabled`. |
| `failure` | `string \| null` | — | Why the last press on this message failed, or `null`. Show it with `role="alert"`. |

### `readAloudProps` options

Reference tier: a building block. `@webmcp-agents/client/chat` exports `readAloudProps` for code that builds its own layer on the library; most apps never import it.

`readAloudProps(read, options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `message` | `AgentMessage` | required | The reply the button reads. |
| `t` | `Translate` | required | The chat's translate function (`useAgentChat().t`). |
| `locale` | `string` | `t.locale` | The page's language, for naming another one ("Arabic"). |
| `language` | `string` | `read.language` | The spoken language, for "No voice can read Arabic aloud here". |

The positional form and `ReadAloudDownload` are gone ([Migration](../../../more/migration.mdx#voice-props-helpers)).

## Returns

`<ReadAloud>` renders the button (named `t("voice.read.start")` in every state, `aria-pressed` while it prepares or
plays, `hint` as its tooltip; 32 px, 44 px under a coarse pointer) and its failure message, then, with `downloadCard`
and when this reply's press offered it, the chat's download card (the voice's size, Download, Cancel, Retry after a
failure).

`readAloudProps(read, options)` returns a `ReadAloudProps`, every string worded with `t`.

## Notes

- Inside `<AgentChat>`, `components.ReadAloud` replaces the button; it gets `ReadAloudProps` and `partProps`.
- The button has no live region: `<AgentChat>` says "Reading aloud…" and "Stopped reading." once, from `read.announcement`.
- A `speech_language` failure names the language ("No voice can read Arabic aloud here.").
- The download card fetches nothing until the person presses Download; reading starts on their next press.
- `<AgentChat>` does not render the buttons or the card while voice mode runs: one speaker at a time.

## See also

- [Read aloud](../../../more/read-aloud.mdx)
- [`useReadAloud`](./use-read-aloud.md)
- [`ChatComponents`](./chat-components.md) (`ReadAloud`)
- [Chat parts](./chat-parts.md) (`readAloud`, `readAloudButton`, `readAloudStatus`)
- [`<AgentChat>`](./agent-chat.md)
- [`createLocalSpeaker`](../voice/create-local-speaker.md), [`createServerSpeaker`](../voice/create-server-speaker.md)
