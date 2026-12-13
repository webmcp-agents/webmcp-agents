---
description: "A reply's speaker button and the on-device voice's download card, and readAloudProps for a button of your own."
---

# `ReadAloud`

The chat's speaker button on one finished reply, for one [`useReadAloud`](./use-read-aloud.md): one accessible name
("Read aloud") with `aria-pressed` while it reads, the tooltip says what a press does and that the voice is generated, and a failure shows in
the page's language with the button left usable.

## Import

```ts
import { ReadAloud, ReadAloudDownload, readAloudProps, useReadAloud } from "@webmcp-agents/chat";
import type { ReadAloudProps } from "@webmcp-agents/chat";
```

## Example

```tsx
const read = useReadAloud({ speaker, language: "en", open });

<ReadAloud read={read} message={message} language="en" />;
<ReadAloudDownload read={read} />;

// a button of your own, worded by the chat's catalog (t from useAgentChat()):
const props = readAloudProps(read, message, t, t.locale, "en");
```

## Props

`<ReadAloud>`:

| Name | Type | Default | Description |
|---|---|---|---|
| `read` | `ReadAloudControls` | — | Required. What `useReadAloud` returns. |
| `message` | `AgentMessage` | — | Required. The reply this button reads. Render it only where `canReadAloud(message)`. |
| `language` | `string` | — | Required. The language read in (BCP 47), named in the message when the speaker lacks it. |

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

### `ReadAloudDownload`

| Name | Type | Default | Description |
|---|---|---|---|
| `read` | `ReadAloudControls` | — | Required. Its `download` drives the card. |

## Returns

`<ReadAloud>` renders the button (named `t("voice.read.start")` in every state, `aria-pressed` while it prepares or
plays, `hint` as its tooltip; 32 px, 44 px under a coarse pointer) and its failure message. `<ReadAloudDownload>` renders the chat's download card while
`read.download.card` is set (the voice's size, Download, Cancel, Retry after a failure), else nothing.

`readAloudProps(read, message, t, locale, language)` returns a `ReadAloudProps`, every string worded with `t`.

## Notes

- Inside `<AgentChat>`, `components.ReadAloud` replaces the button; it gets `ReadAloudProps` and `partProps`.
- The button has no live region: `<AgentChat>` says "Reading aloud…" and "Stopped reading." once, from `read.announcement`.
- A `speech_language` failure names the language ("No voice can read Arabic aloud here.").
- The download card fetches nothing until the person presses Download; reading starts on their next press.
- `<AgentChat>` does not render the buttons or the card while voice mode runs: one speaker at a time.

## See also

- [Read aloud](../../more/read-aloud.mdx)
- [`useReadAloud`](./use-read-aloud.md)
- [`ChatComponents`](./chat-components.md) (`ReadAloud`)
- [Chat parts](./chat-parts.md) (`readAloud`, `readAloudButton`, `readAloudStatus`)
- [`<AgentChat>`](./agent-chat.md)
- [`createLocalSpeaker`](../voice/create-local-speaker.md), [`createCloudSpeaker`](../voice/create-cloud-speaker.md)
