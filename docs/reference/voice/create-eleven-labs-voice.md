---
description: "Voice mode on an ElevenLabs agent: the person talks with your ElevenLabs agent while it runs the page's tools under the cursor, with a conversation token from your endpoint."
---

# `createElevenLabsVoice`

A `VoiceEngine` for [`<AgentChat voice>`](../chat/agent-chat.md) that talks with your ElevenLabs agent over WebRTC.
The agent, its model and its prompt live on ElevenLabs, so the chat handler's model, instructions and skills do not
apply to it: write the agent's prompt on ElevenLabs. What does apply: the page's tools run under the cursor through the
chat, with their cards, the agent's tool selection, the server's allowlist, the confirm gate and the redaction rules;
both sides' words become the chat's messages, so the person can end voice mode and go on typing.

The agent reaches the page's tools through two client tools, `page_tools` and `call_page_tool`, that
[`setupElevenLabsAgent`](../chat/setup-eleven-labs-agent.md) registers on it once. A private agent connects with a
token from your endpoint, [`createElevenLabsHandler`](../chat/create-eleven-labs-handler.md); the API key never reaches
the browser.

## Import

```ts
import { createElevenLabsVoice, DEFAULT_ELEVENLABS_ENDPOINT, ELEVENLABS_CLIENT_PACKAGE, ELEVENLABS_REPLY_WAIT_MS, elevenLabsConfirmationNote } from "@webmcp-agents/voice/elevenlabs";
import type { ElevenLabsVoiceOptions, ElevenLabsClientModule, ElevenLabsConversation, ElevenLabsSessionOptions } from "@webmcp-agents/voice/elevenlabs";
```

`@elevenlabs/client` is an optional peer: install it next to this package.

```bash
pnpm add @elevenlabs/client
```

## Example

<include meta='title="chat.tsx"'>/_examples/shared/reference/voice/create-eleven-labs-voice.tsx</include>

## Options

`createElevenLabsVoice(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `agentId` | `string` | the endpoint's first agent | Your ElevenLabs agent's id. Sent to the endpoint, which must list it. Required with `endpoint: false`. |
| `endpoint` | `string \| false` | `"/api/elevenlabs"` | Your `createElevenLabsHandler` route. `false` connects to a public agent by `agentId`, with no token, no allowlist and only the engine's own bounds. |
| `maxDurationMs` | `number` | `600000` | The longest session, capped by the endpoint's own limit. |
| `idleMs` | `number` | `60000` | Silence from both sides that ends the session, capped by the endpoint's own limit. |
| `id` | `string` | `"elevenlabs"` | The engine's id. |
| `label` | `string` | the chat's words | Shown when the chat names the engine. |
| `fetch` | `typeof fetch` | `fetch` | What the endpoint's requests go through. |
| `loadClient` | `() => Promise<ElevenLabsClientModule>` | `import("@elevenlabs/client")` | Test seam: a stubbed client. |
| `getUserMedia` | `(constraints) => Promise<MediaStream>` | `navigator.mediaDevices.getUserMedia` | Test seam: the microphone request. |

## Returns

A `VoiceEngine`. Its `status()` turns `unavailable` with code `voice_not_configured` once the endpoint says it has no
key (checked on the first subscriber), and `unavailable` with code `voice_unavailable` and a reason naming
`@elevenlabs/client` once a session found the package missing. Each `start(context)` returns a `VoiceSession`:

1. In the person's press: the microphone is asked for (the permission prompt), as ElevenLabs' docs advise before
   `startSession`. That stream is released once the SDK has its own.
2. `@elevenlabs/client` is loaded (a dynamic `import()`, only now).
3. `GET endpoint`: whether it is set up, its limits and its allowlist; `POST endpoint` `{ agentId }`: a token.
4. `Conversation.startSession({ conversationToken, connectionType: "webrtc", clientTools })`.
5. `listening`, `thinking` (the person spoke and the agent has not answered yet, at most `ELEVENLABS_REPLY_WAIT_MS`,
   15 s, or until the person mutes; or a tool is running), `speaking` (the agent's audio plays).

| End | When |
|---|---|
| `user` / `closed` | The chat ended it (`session.end()`). |
| `idle` | No speech from either side for the idle limit (a reply playing or a tool running holds the clock). |
| `max-duration` | The maximum length, after the reply or tool under way (at most 30 s later). |
| `disconnected` | The conversation dropped after it was open, or the agent ended it. |
| `error` | It could not start: `code` is `voice_not_configured`, `rate_limited`, `voice_failed`, `voice_unavailable` (`@elevenlabs/client` is not installed), or the microphone's own (`microphone_blocked`, `microphone_missing`, `microphone_insecure`, `microphone_failed`). |

Every way out ends the ElevenLabs conversation, which releases the microphone and stops the audio, and keeps the
conversation in the chat. A tool already running finishes on the page and its card shows its result.

## Notes

- Both bridge tools go through the same runner as the hosted realtime engine ([bridge tools](./bridge-tools.md)):
  `page_tools` lists the page's tools now (through the agent's tool selection and the server's allowlist, capped);
  `call_page_tool` runs one through `context.callTool`. A tool outside the allowlist, a bridge or sub-agent name, or a
  tool the page no longer has answers `Error [unavailable]` without reaching the page. `call_page_tool`'s `arguments`
  arrive as JSON text (ElevenLabs' schema has no free-form object) and are parsed here; text that is not a JSON object
  answers `Error [invalid_input]`.
- A confirm-gated tool waits for the person's click on the page or in the chat. An ElevenLabs agent says nothing while a
  client tool is open, so when the tool parks, the bridge call answers at once with `elevenLabsConfirmationNote(prompt)`
  (what needs confirming, that a click is needed, and that the result follows) and the agent says that out loud. The
  page call keeps running; once the person clicks (or declines), its real result reaches the agent as a silent
  contextual update, which it uses on its next turn. Nothing the agent hears confirms it, and the idle clock waits
  while the confirmation is open.
- Transcripts: the person's words arrive as one final message per turn (`onMessage`, role `user`), the agent's as one
  message per response, joined into the turn's reply, which ends when the agent stops speaking (or, for a reply that
  was only a tool call, when the person speaks again). Barge-in (`onInterruption`) ends the reply marked cut short; the
  SDK drops the cut response's audio, and its words arriving later are dropped here. ElevenLabs' later correction of an interrupted reply's text is
  not applied: the chat keeps what arrived.
- The bounds are the page's: they end an honest client's session. Set the agent's own maximum conversation duration
  on ElevenLabs too.
- With a Content Security Policy, `connect-src` needs ElevenLabs' and LiveKit's origins (see ElevenLabs' docs for the
  current list), and the SDK's audio worklets need `blob:` in `script-src` unless you host them yourself.

## See also

- [`setupElevenLabsAgent`](../chat/setup-eleven-labs-agent.md): run once first
- [`createElevenLabsHandler`](../chat/create-eleven-labs-handler.md): the endpoint
- [Bridge tools](./bridge-tools.md)
- [Voice types](../chat/voice-types.md): `VoiceEngine`, `VoiceContext`, `VoiceSession`
