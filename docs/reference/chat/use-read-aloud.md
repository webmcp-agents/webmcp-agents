---
description: "Read-aloud for a chat of your own: one reply at a time, started only by the person's press, its text parts only, and the on-device voice's download offer."
---

# `useReadAloud`

What `<AgentChat>`'s speaker buttons run on, for a chat of your own: it reads one assistant message aloud at a time,
starts only on the person's press, stops on a second press, another message's press or `stop()`, and speaks the
message's text parts and nothing else. Given `chat`, it reads through the agent server's speech when the server's
manifest turns it on (`voice: { speech: true }`); a `speaker` you pass wins.

## Import

```ts
import { canReadAloud, spokenText, useReadAloud } from "@webmcp-agents/chat";
import type {
  ReadAloudAnnouncement,
  ReadAloudControls,
  ReadAloudState,
  UseReadAloudOptions,
} from "@webmcp-agents/chat";
```

## Example

A speaker button on each reply, under [`<WebAgentsProvider>`](../react/web-agents-provider.md): no speaker is passed,
so reading posts to the agent server's `/speech` when its manifest enables it.

<include meta='title="components/my-thread.tsx"'>/_examples/shared/reference/chat/use-read-aloud.tsx</include>

## Options

`useReadAloud(options)` takes a `UseReadAloudOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `chat` | `Pick<AgentChatState, "t" \| "server">` | none | What [`useAgentChat()`](./use-agent-chat.md) returns: its locale is the default language, and its agent server's manifest says whether the server speaks. |
| `speaker` | `Speaker` | the server's, when its manifest has `speech.enabled` | A speaker of your own, which wins over the server's ([`createLocalSpeaker`](../voice/create-local-speaker.md) speaks on the device). Without either, or without `createPlayback`, read-aloud is not offered (`available: false`). |
| `language` | `string` | the chat's locale (`"en"` without `chat`) | The language to read in (BCP 47). `<AgentChat>` passes `voiceLanguage`. |
| `open` | `boolean` | `true` | Whether the chat is open. Turning `false` stops reading. |

## Returns

A `ReadAloudControls`, for the speaker buttons ([`ReadAloud`](./read-aloud.md)) and the voice's download card:

| Name | Type | Description |
|---|---|---|
| `available` | `boolean` | Read-aloud is offered: a speaker that can play. |
| `activeId` | `string \| null` | The message being read, or `null`. |
| `state` | `ReadAloudState` | That message's state: `idle` (none is read), `preparing` (the voice loading, the first sentence being made) or `playing`. |
| `stateOf(messageId)` | `(messageId: string) => ReadAloudState` | One message's state, for its button. |
| `toggle(message)` | `(message: AgentMessage) => void` | The press on a message's button: read it (stopping any other), or stop it when it is the one being read. Call it from the click itself: the audio starts in that gesture. |
| `stop()` | `() => void` | Stop reading now (sending, a new conversation). Safe to call when nothing is read. |
| `error` | `{ messageId: string; code: ChatErrorCode } \| null` | The last press's failure and the message it was on (`speech_language`, `speech_failed`, the endpoint's code), or `null`. |
| `status` | `AdapterStatus \| undefined` | The speaker's status. |
| `languageSupported` | `boolean` | The speaker's `languages` cover `language`. |
| `download` | `VoicePrepare` | The on-device voice's download offer and progress ([`VoicePrepare`](./voice-helpers.md#voiceprepare)); [`ReadAloud`](./read-aloud.md) shows it as a card under the reply whose press offered it. |
| `announcement` | `{ kind: ReadAloudAnnouncement; id: number } \| null` | The latest thing to say once in a polite live region: `started` or `stopped`. `id` changes with each one. |
| `offeredFor` | `string \| null` | The message whose press offered the voice's download, kept while the card shows, so the progress stays with that reply; else `null`. |
| `speaker` | `Speaker \| undefined` | The speaker read-aloud runs on: yours, else the server's; `undefined` while there is none. |
| `language` | `string` | The language it reads in (BCP 47). |
| `name` | `string \| undefined` | The voice's name (its selected model, else its label), for the download card. |
| `models` | `readonly ModelChoice[]` | The speaker's models, the same array while unchanged; empty when it has none. |

### Also exported

- `canReadAloud(message)`: `true` for an assistant message with words in it; only those get a button.
- `spokenText(message)`: what is read, the message's text parts joined by blank lines, or `""`. Markdown stays: the speaker reduces it to words.

## Notes

- One message at a time; the audio output is made in the first press and reused by later ones.
- Tool cards, reasoning, catalog components, quotes and error details are never spoken.
- A reply that only repeats a sub-agent's answer word for word is left out, as the message list leaves it out.
- An on-device voice (Supertonic 3, [`createLocalSpeaker`](../voice/create-local-speaker.md)) not on the device is offered first: nothing is fetched until the person agrees.
- A voice already on the device loads without asking; reading after a download starts on the person's next press.
- A language the speaker lacks fails the press with `speech_language` rather than reading with the wrong voice.
- Unmounting or a new speaker stops reading and closes the audio output.
- In `<AgentChat>`, starting voice mode stops read-aloud and hides its buttons until it ends: one speaker at a time.
- The server's speaker is `@webmcp-agents/voice`'s, loaded by the chat once the manifest enables speech: install that package, or the console says to and read-aloud stays off.

## See also

- [Read aloud](../../more/read-aloud.mdx)
- [`ReadAloud`](./read-aloud.md)
- [`<AgentChat>`](./agent-chat.md) (`speaker`, `voiceLanguage`)
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) (`voice.speech`)
- [Voice helpers](./voice-helpers.md)
- [Voice types](./voice-types.md) (`Speaker`)
- [`createLocalSpeaker`](../voice/create-local-speaker.md), [`createCloudSpeaker`](../voice/create-cloud-speaker.md)
