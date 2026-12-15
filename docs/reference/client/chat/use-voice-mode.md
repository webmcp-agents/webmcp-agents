---
description: "Voice mode for a chat of your own: a VoiceEngine's session started in the person's press, ended by the same control, Escape or closing, the conversation kept."
---

# `useVoiceMode`

What `<AgentChat>`'s voice button runs on, for a chat of your own: it starts a `VoiceEngine`'s session only in the
person's press, after one consent for every model it downloads, ends it on the same press, Escape, the chat closing or
unmounting, and keeps the conversation: both sides' words are the chat's messages. Given `chat`, it runs on the agent
server's realtime voice when the server's manifest turns it on (`voice: { realtime: … }`); an `engine` you pass wins.

## Import

```ts
import { useVoiceMode } from "@webmcp-agents/client/chat";
import type {
  UseVoiceModeOptions, VoiceModeAnnouncement, VoiceModeControls, VoiceModeState,
} from "@webmcp-agents/client/chat";
import type { OpenVoiceOptions, VoiceBridge } from "@webmcp-agents/client";
```

## Example

A voice bar under [`<WebAgentsProvider>`](../react/web-agents-provider.md): no engine is passed, so voice mode runs on
the agent server's realtime voice when its manifest enables it, and the bar is not shown otherwise.

<include meta='title="components/my-voice-bar.tsx"'>/_examples/shared/reference/client/chat/use-voice-mode.tsx</include>

## Options

`useVoiceMode(options)` takes a `UseVoiceModeOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `chat` | `Pick<AgentChatState, "t" \| "server" \| "session">` | none | What [`useAgentChat()`](./use-agent-chat.md) returns: the conversation the voice turns go into, its language and strings, and the agent server whose manifest says whether it offers realtime voice. Without it, pass `session`. |
| `engine` | `VoiceEngine` | the server's realtime voice, when its manifest has `realtime.enabled` | An engine of your own, which wins over the server's ([`createCascadeVoice`](../voice/create-cascade-voice.md) on the device). Without either, voice mode is not offered (`available: false`). |
| `session` | `Pick<AgentSession, "openVoice">` | `chat.session` | The conversation the voice turns go into, for a chat that has no `useAgentChat()`: an object with `openVoice(options)`, which opens a voice session in it (`useAgentChat().session` has one). |
| `language` | `string` | the chat's locale (`"en"` without `chat`) | The language to listen and speak in (BCP 47). `<AgentChat>` passes `voiceLanguage`. |
| `translate` | `Translate` | `chat.t`, else English | The chat's strings, for the lines an engine speaks itself (a tool waiting for a click). |
| `open` | `boolean` | `true` | Whether the chat is open. Turning `false` ends the session with `reason: "closed"`. |
| `deviceId` | `string` | the system's default input | The microphone the person picked. |

### `OpenVoiceOptions`

What the hook passes to `session.openVoice(options)` in the press; a chat that runs an engine without the hook passes
it itself.

| Name | Type | Default | Description |
|---|---|---|---|
| `language` | `string` | — | Required. The language to listen and speak in (BCP 47). |
| `translate` | `Translate` | — | Required. The chat's strings, for the lines an engine speaks itself (`voice.*` keys). |
| `deviceId` | `string` | the system's default input | The microphone the person picked. |

## Returns

A `VoiceModeControls`, what [`VoiceControl`](./voice-control.md) and a replacement for it are given:

| Name | Type | Description |
|---|---|---|
| `available` | `boolean` | Voice mode is offered: an engine (yours or the server's) and a conversation to put the turns in. |
| `state` | `VoiceModeState` | `idle` (off), or the session's `connecting`, `listening`, `thinking` or `speaking`. |
| `muted` | `boolean` | The microphone is muted: nothing said is heard, the session stays open. |
| `level()` | `() => number` | The input level now, 0–1; 0 when muted or not listening. `meterRef` does the polling for you. |
| `outputLevel()` | `() => number \| undefined` | The agent's voice level now, 0–1, while it speaks; `undefined` when the engine reports none. Optional. |
| `toggle()` | `() => void` | The control's press: start when idle, end otherwise. Call it from the click itself: the microphone and the audio are asked for in it. |
| `mute(muted?)` | `(muted?: boolean) => void` | Mute (`true`, the default) or unmute. |
| `end(reason?)` | `(reason?: "user" \| "closed") => void` | End the session; `"user"` by default. Nothing when none runs. |
| `lastEnd` | `VoiceEnd \| null` | How the last session ended (`reason`: `user`, `closed`, `idle`, `max-duration`, `disconnected`, `error`; `code` for the words), cleared when a new one starts. |
| `error` | `ChatErrorCode \| null` | A failure before a session could start (the engine is unavailable here), or `null`. |
| `status` | `AdapterStatus \| undefined` | The engine's status (a download to offer, unavailable with a reason…). |
| `download` | `VoicePrepare` | The download offer and its progress ([`VoicePrepare`](./voice-helpers.md#voiceprepare)); [`VoiceControl`](./voice-control.md) shows it as its download card. |
| `downloads` | `readonly ModelChoice[]` | Every model the engine would download, each with its size, for the one offer. |
| `announcement` | `{ kind: VoiceModeAnnouncement; id: number } \| null` | The latest thing to say once: a state, `muted`, `unmuted` or `ended`. `id` changes with each one. |
| `engine` | `VoiceEngine \| undefined` | The engine voice mode runs on: yours, else the server's; `undefined` while there is none. |
| `language` | `string` | The language it listens and speaks in (BCP 47). |
| `name` | `string \| undefined` | The engine's name (its selected model, else its label), for the control and the download card. |
| `models` | `readonly ModelChoice[]` | The engine's models, the same array while unchanged; empty when it has none. |
| `meterRef` | `RefObject<HTMLElement \| null>` | Put it on the element that shows the level: `--wa-chat-mic-level` (0–1) follows the person while they talk unmuted and the agent while it speaks, once per frame, never under reduced motion. |

### `VoiceBridge`

What `session.openVoice(options)` returns: the session's link to the conversation.

| Name | Type | Description |
|---|---|---|
| `context` | `VoiceContext` | What the engine's `start` gets ([Voice types](../voice-types.md)). |
| `close()` | `() => void` | The session is over: tool events stop, a reply still running ends at its next step boundary, every message is kept. Later calls on the context do nothing. Safe to call twice. |
| `onReset(listener)` | `(listener: () => void) => () => void` | Told when a new conversation or a restore drops the turns the session speaks for; the hook ends the session then. Returns the unsubscribe. |

## Notes

- The engine's `start` is called only inside `toggle()`, never on mount.
- Models not on the device are offered in one card first: nothing is fetched until the person agrees, then they press again.
- Escape ends the session only when focus is in the chat's own UI (`[data-web-agents-ui]`); the page's Escape stays the page's.
- A new conversation, a restore, `open` turning `false`, unmounting and a new engine all end the session.
- Ending a session releases the microphone and stops playback; the conversation stays.
- In `<AgentChat>`, starting voice mode stops dictation and read-aloud and hides their buttons and the quote button until it ends.
- The server's engine loads on the person's press: `@webmcp-agents/client/voice/realtime` and the provider's package the manifest names (`@ai-sdk/openai` for `openai`, `@ai-sdk/google` for `google`). A package that is not installed is named in the console (`install @ai-sdk/openai`) and voice mode is unavailable.
- `xai/` realtime models are not enabled: an `xai/…` id leaves voice off ([`createWebMCPAgentServer`](../../server/create-web-mcp-agent-server.md#voice) `voice.realtime`).

## See also

- [Voice mode](../../../more/voice-mode.mdx)
- [`VoiceControl`](./voice-control.md)
- [`<AgentChat>`](./agent-chat.md) (`voice`, `voiceLanguage`)
- [`useAgentChat`](./use-agent-chat.md) (`session.openVoice`)
- [`createWebMCPAgentServer`](../../server/create-web-mcp-agent-server.md) (`voice.realtime`)
- [Voice types](../voice-types.md) (`VoiceEngine`, `VoiceContext`, `VoiceEnd`)
- [Voice helpers](./voice-helpers.md)
- [`createCascadeVoice`](../voice/create-cascade-voice.md), the server's `voice.realtime` ([Voice mode](../../../more/voice-mode.mdx)), an ElevenLabs engine in [the Next.js example](../../../examples/nextjs.mdx)
