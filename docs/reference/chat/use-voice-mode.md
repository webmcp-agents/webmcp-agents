---
description: "Voice mode for a chat of your own: a VoiceEngine's session started in the person's press, ended by the same control, Escape or closing, the conversation kept."
---

# `useVoiceMode`

What [`<AgentChat voice>`](./agent-chat.md) runs on, for a chat of your own: it starts a `VoiceEngine`'s session only
in the person's press, after one consent for every model it downloads, ends it on the same press, Escape, the chat
closing or unmounting, and keeps the conversation: both sides' words are the session's messages.

## Import

```ts
import { useVoiceMode } from "@webmcp-agents/chat";
import type {
  OpenVoiceOptions,
  UseVoiceModeOptions,
  VoiceBridge,
  VoiceModeAnnouncement,
  VoiceModeControls,
  VoiceModeState,
} from "@webmcp-agents/chat";
```

## Example

```tsx
// engine: createCascadeVoice({ transcriber, speaker }) from @webmcp-agents/voice, created once
const chat = useAgentChat({ agent });
const voice = useVoiceMode({ engine, session: chat.session, language: "en", translate: chat.t, open });

<button type="button" onClick={voice.toggle} aria-pressed={voice.state !== "idle"}>
  {voice.state === "idle" ? "Start voice mode" : voice.state}
</button>;
{voice.state !== "idle" && <button onClick={() => voice.mute(!voice.muted)}>Mute</button>}
// render voice.download.card as the download offer, voice.lastEnd as why it ended
```

## Options

`useVoiceMode(options)` takes a `UseVoiceModeOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `engine` | `VoiceEngine \| undefined` | — | Required (may be `undefined`). The app's engine. Without one, voice mode is not offered (`available: false`). |
| `session` | `Pick<AgentSession, "openVoice">` | — | Required. The conversation the voice turns go into: [`useAgentSession()`](./use-agent-session.md), or `useAgentChat().session`. |
| `language` | `string` | — | Required. The language to listen and speak in (BCP 47). `<AgentChat>` passes `voiceLanguage`, else its locale. |
| `translate` | `Translate` | — | Required. The chat's translate function, for the lines an engine speaks itself (a tool waiting for a click). |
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
| `available` | `boolean` | Voice mode is offered: an engine was given. |
| `state` | `VoiceModeState` | `idle` (off), or the session's `connecting`, `listening`, `thinking` or `speaking`. |
| `muted` | `boolean` | The microphone is muted: nothing said is heard, the session stays open. |
| `level()` | `() => number` | The input level now, 0–1; 0 when muted or not listening. Poll it once per frame while listening. |
| `toggle()` | `() => void` | The control's press: start when idle, end otherwise. Call it from the click itself: the microphone and the audio are asked for in it. |
| `mute(muted?)` | `(muted?: boolean) => void` | Mute (`true`, the default) or unmute. |
| `end(reason?)` | `(reason?: "user" \| "closed") => void` | End the session; `"user"` by default. Nothing when none runs. |
| `lastEnd` | `VoiceEnd \| null` | How the last session ended (`reason`: `user`, `closed`, `idle`, `max-duration`, `disconnected`, `error`; `code` for the words), cleared when a new one starts. |
| `error` | `ChatErrorCode \| null` | A failure before a session could start (the engine is unavailable here), or `null`. |
| `status` | `AdapterStatus \| undefined` | The engine's status (a download to offer, unavailable with a reason…). |
| `download` | `VoicePrepare` | The download offer and its progress ([`useVoicePrepare`](./voice-helpers.md)); render it with [`VoiceModeDownload`](./voice-control.md). |
| `downloads` | `readonly ModelChoice[]` | Every model the engine would download, each with its size, for the one offer. |
| `announcement` | `{ kind: VoiceModeAnnouncement; id: number } \| null` | The latest thing to say once: a state, `muted`, `unmuted` or `ended`. `id` changes with each one. |

### `VoiceBridge`

What `session.openVoice(options)` returns: the session's link to the conversation.

| Name | Type | Description |
|---|---|---|
| `context` | `VoiceContext` | What the engine's `start` gets ([Voice types](./voice-types.md)). |
| `close()` | `() => void` | The session is over: tool events stop, a reply still running ends at its next step boundary, every message is kept. Later calls on the context do nothing. Safe to call twice. |
| `onReset(listener)` | `(listener: () => void) => () => void` | Told when a new conversation or a restore drops the turns the session speaks for; the hook ends the session then. Returns the unsubscribe. |

## Notes

- The engine's `start` is called only inside `toggle()`, never on mount.
- Models not on the device are offered in one card first: nothing is fetched until the person agrees, then they press again.
- Escape ends the session only when focus is in the chat's own UI (`[data-web-agents-ui]`); the page's Escape stays the page's.
- A new conversation, a restore, `open` turning `false`, unmounting and a new engine all end the session.
- Ending a session releases the microphone and stops playback; the conversation stays.
- In `<AgentChat>`, starting voice mode stops dictation and read-aloud and hides their buttons and the quote button until it ends.
- The engine comes from your app: `@webmcp-agents/chat` never imports `@webmcp-agents/voice`.
- `xai/` realtime models are not enabled: an `xai/…` id leaves voice off ([`createRealtimeHandler`](./create-realtime-handler.md)).

## See also

- [Voice mode](../../more/voice-mode.mdx)
- [`VoiceControl`](./voice-control.md)
- [`<AgentChat>`](./agent-chat.md) (`voice`, `voiceLanguage`)
- [`useAgentSession`](./use-agent-session.md) (`openVoice`)
- [Voice types](./voice-types.md) (`VoiceEngine`, `VoiceContext`, `VoiceEnd`)
- [Voice helpers](./voice-helpers.md)
- [`createCascadeVoice`](../voice/create-cascade-voice.md), [`createRealtimeVoice`](../voice/create-realtime-voice.md), [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md)
