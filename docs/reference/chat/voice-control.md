---
description: "The composer's voice-mode control and its one download card for every model, and voiceControlProps for a control of your own."
---

# `VoiceControl`

The chat's voice-mode control for one [`useVoiceMode`](./use-voice-mode.md): one button that starts and ends the
session, the state in words, mute, the input level while listening (none under reduced motion), each change said once
to assistive technology, and why the last session ended with the same button to start again.

## Import

```ts
import { useVoiceMode, VoiceControl, voiceControlProps, VoiceModeDownload } from "@webmcp-agents/chat";
import type { VoiceControlProps } from "@webmcp-agents/chat";
```

## Example

```tsx
const voice = useVoiceMode({ engine, session: chat.session, language: "en", translate: chat.t, open });

<VoiceControl voice={voice} />;
<VoiceModeDownload voice={voice} />;

// a control of your own, worded by the chat's catalog:
const props = voiceControlProps(voice, chat.t);
```

## Props

`<VoiceControl>`:

| Name | Type | Default | Description |
|---|---|---|---|
| `voice` | `VoiceModeControls` | — | Required. What `useVoiceMode` returns. |

### `VoiceControlProps`

What the built-in control renders from, and what `components.VoiceControl` gets (with `PartProps`):

| Name | Type | Default | Description |
|---|---|---|---|
| `state` | `VoiceModeState` | — | `idle`, or the session's `connecting`, `listening`, `thinking` or `speaking`. |
| `muted` | `boolean` | — | The microphone is muted; the session stays open. |
| `toggle()` | `() => void` | — | The press: start when idle (call it from the click itself: the microphone is asked for in it), end otherwise. |
| `toggleMute()` | `() => void` | — | Mute or unmute. |
| `level()` | `() => number` | — | The input level now, 0–1. Poll it once per frame while `listening`; skip it under reduced motion. |
| `outputLevel()` | `() => number \| undefined` | — | The agent's voice level now, 0–1, while `speaking`; `undefined` when the engine reports none (show a steady wave). The built-in orb follows it. |
| `end()` | `() => void` | — | End the session: the End button at the row's end while a session runs. |
| `endLabel` | `string` | — | End's visible text ("End"); its accessible name is `label`. |
| `label` | `string` | — | The button's accessible name ("Start voice mode", "End voice mode"), in the page's language. |
| `stateLabel` | `string` | — | The state in words ("Listening", "Muted"…), shown beside the button while a session runs; `""` when idle. |
| `muteLabel` | `string` | — | The mute button's accessible name ("Mute microphone", "Unmute microphone"). |
| `unavailable` | `boolean` | — | The engine cannot run here (a language it lacks, a missing package, an endpoint not set up): render `aria-disabled`. |
| `hint` | `string` | — | The button's tooltip: `label`, or why voice mode cannot run here when `unavailable` ("Voice isn't set up on this site."), so a disabled button explains itself. |
| `message` | `string \| null` | — | Why the last session ended or a press failed, shown while idle; `null` after the person's own end. |
| `announcement` | `string` | — | Each state change, mute and the end, once each, for a polite live region. |

### `VoiceModeDownload`

| Name | Type | Default | Description |
|---|---|---|---|
| `voice` | `VoiceModeControls` | — | Required. Its `download` and `downloads` drive the card. |

## Returns

`<VoiceControl>` renders the Start button. While a session runs it fills the composer's row instead of the message
box: an orb (`voiceLevel`, driven by the `--wa-chat-mic-level` property) whose wave follows the person's voice while
listening and the agent's while it speaks (`outputLevel`; a steady wave when the engine reports none), the state in
words, mute, and End at the row's end. Start and End are plain buttons (never `aria-pressed`); when one replaces the
other, focus moves with it. Mute is named `t("voice.mode.mute")` in both states with `aria-pressed` while muted
(`muteLabel` is its tooltip); End and mute are described by the state in words. Then the end message and a live region.
`<VoiceModeDownload>` renders one download card for every model the engine would fetch, each named with its size,
while `voice.download.card` is set, else nothing.

`voiceControlProps(voice, t)` returns a `VoiceControlProps`, every string worded with `t`.

## Notes

- Inside `<AgentChat>`, `components.VoiceControl` replaces the control; it gets `VoiceControlProps` and `partProps`.
- An idle control that is `unavailable` ignores the press; a running one always ends.
- The download card fetches nothing until the person agrees; starting takes one more press once the models are here.
- `<AgentChat>` wraps `toggle` so that starting stops dictation and read-aloud first: one microphone and one speaker at a time.

## See also

- [Voice mode](../../more/voice-mode.mdx)
- [`useVoiceMode`](./use-voice-mode.md)
- [`ChatComponents`](./chat-components.md) (`VoiceControl`)
- [Chat parts](./chat-parts.md) (`voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus`)
- [`<AgentChat>`](./agent-chat.md)
- [`createCascadeVoice`](../voice/create-cascade-voice.md), [`createRealtimeVoice`](../voice/create-realtime-voice.md), [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md)
