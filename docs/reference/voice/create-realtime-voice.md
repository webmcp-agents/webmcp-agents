---
description: "Deprecated: the agent server offers voice mode from its manifest. Voice mode on a hosted speech-to-speech model (OpenAI, Google, xAI): the person talks with the model while it runs the page's tools under the cursor, with a short-lived credential from your endpoint."
---

# `createRealtimeVoice`

> Deprecated: set `voice: { realtime: { provider, model } }` on the agent server; `<AgentChat>` offers voice mode from
> its manifest and loads the provider's package itself (an engine you pass as `voice` still wins). It still works and
> warns once in development; see [Migration](../../more/migration.mdx#create-realtime-voice).

A `VoiceEngine` for [`<AgentChat voice>`](../chat/agent-chat.md) that talks with a hosted speech-to-speech model over
the AI SDK's realtime session. The model hears the person and answers in speech; the page's tools run under the cursor
through the chat, with their cards, the confirm gate and the redaction rules; both sides' words become the chat's
messages, so the person can end voice mode and go on typing. The session connects with a short-lived credential from
your app's endpoint, [`createRealtimeHandler`](../chat/create-realtime-handler.md), which also sets its instructions and
tools: the browser sends only the agent's id and the page's tools.

Skills and sub-agents do not apply to a hosted session: its model runs at the provider, not in the chat's tool loop.

## Import

```ts
import { createRealtimeVoice, confirmationLine, DEFAULT_REALTIME_ENDPOINT, REALTIME_SAMPLE_RATE, REPLY_WAIT_MS, SPEECH_HOLD_MS } from "@webmcp-agents/voice/realtime";
import { capLimits, createSessionBounds, DEFAULT_SESSION_LIMITS, MAX_DRAIN_MS, createSdkConnection } from "@webmcp-agents/voice/realtime";
import type { RealtimeVoiceOptions, RealtimeMicrophone, SessionLimits, SessionBounds, BoundReason } from "@webmcp-agents/voice/realtime";
import type { CreateRealtimeConnection, RealtimeConnection, RealtimeConnectionOptions } from "@webmcp-agents/voice/realtime";
```

## Example

```tsx
import { openai } from "@ai-sdk/openai";
import { AgentChat } from "@webmcp-agents/chat";
import { createRealtimeVoice } from "@webmcp-agents/voice/realtime";

// The model object holds no key: it is safe in the browser. The agent server's /realtime mints the credential.
const voice = createRealtimeVoice({ model: openai.experimental_realtime("gpt-realtime") });

<AgentChat agent={shopper} voice={voice} />;
```

## Options

`createRealtimeVoice(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `Experimental_RealtimeModel` | required | The provider's realtime model, built in app code: `openai.experimental_realtime("gpt-realtime")` or `google.experimental_realtime(…)` (xAI is kept off by the endpoint for now: its credential cannot carry the server's instructions). It must be turn-based and connect with a short-lived credential; otherwise this throws. |
| `endpoint` | `string` | the provider's `{endpoint}/realtime`, else `"/api/realtime"` | Deprecated: set the provider's `endpoint` once ([Migration](../../more/migration.mdx#engine-endpoint)). Your `createRealtimeHandler` route; still works and warns once in development. |
| `maxDurationMs` | `number` | `600000` | The longest session, capped by the endpoint's own limit. |
| `idleMs` | `number` | `60000` | Silence from both sides that ends the session, capped by the endpoint's own limit. |
| `sessionConfig` | `Omit<Partial<Experimental_RealtimeSessionConfig>, "instructions" \| "tools" \| "voice">` | none | Browser-side settings: turn detection, audio formats. Instructions, tools and the voice are the endpoint's, and are dropped here if given; so is any setting the endpoint fixed (its GET's `fixed`). |
| `id` | `string` | `"realtime"` | The engine's id. |
| `label` | `string` | the chat's words | Shown when the chat names the engine. |
| `fetch` | `typeof fetch` | `fetch` | What the endpoint's GET goes through. |
| `connection` | `CreateRealtimeConnection` | the AI SDK session | Test seam: a scripted connection. |
| `openMicrophone` | `(options) => Promise<RealtimeMicrophone>` | `openMicrophone` | Test seam: a scripted microphone. |

## Returns

A `VoiceEngine`. Its `status()` turns `unavailable` with code `voice_not_configured` once the endpoint says it has no
key (checked on the first subscriber). Each `start(context)` returns a `VoiceSession`:

1. In the person's press: the microphone opens (this package's capture, echo-cancelled, at 24 kHz unless
   `sessionConfig.inputAudioFormat.rate` says otherwise).
2. `GET endpoint`: whether it can mint, its limits and its allowlist.
3. The AI SDK session posts `{ sessionConfig: { tools, inputAudioTranscription } }` to `endpoint?agent=<id>&language=<code>`,
   connects with the credential it gets back, and sends the session's settings.
4. `listening`, `thinking` (the person stopped, the model or a tool is working), `speaking` (the model's audio plays).

| End | When |
|---|---|
| `user` / `closed` | The chat ended it (`session.end()`). |
| `idle` | No speech from either side for the idle limit. A reply playing, a tool running, a reply awaited (at most `REPLY_WAIT_MS`, 15 s, after the person stopped) or the person mid-sentence (at most `SPEECH_HOLD_MS`, 2 minutes; muting ends it) holds the clock. |
| `max-duration` | The maximum length, after the reply under way (at most `MAX_DRAIN_MS`, 30 s, later). |
| `disconnected` | The connection dropped after it was open, or the provider closed the session. |
| `error` | It could not start: `code` is `voice_not_configured`, `rate_limited`, `voice_failed`, or the microphone's own (`microphone_blocked`, `microphone_missing`, `microphone_insecure`, `microphone_failed`). |

Every way out releases the microphone, stops playback and keeps the conversation. A tool already running finishes on
the page and its card shows its result.

## Notes

- Tool calls run through `context.callTool`, direct or through the [bridge tools](./bridge-tools.md), which reach
  tools that appeared after the session started (a navigation). Calls outside the endpoint's allowlist answer
  `Error [unavailable]` without reaching the page; the agent's tool selection applies to both paths.
- A tool that parks on a confirmation makes the model say, in one short reply, what needs confirming and that it needs
  a click (`confirmationLine(prompt)`). Nothing the model hears confirms it: the call keeps waiting for the person's
  click on the page or in the chat.
- Barge-in: when the person starts talking over a reply, the AI SDK session stops the audio and trims the model's
  reply to what was heard, the engine cancels the response at the provider and drops any of its audio still
  arriving; the chat keeps the reply's words so far, marked cut short.
- The bounds are the page's: they end an honest client's session. The server-side bounds are the endpoint's rate
  limits and budget ([`createRealtimeHandler`](../chat/create-realtime-handler.md#notes)).
- A response that is only a tool call closes its message when it ends, so the person's next words and the agent's
  answer to them follow in order.
- The AI SDK session plays the model's audio itself (it knows what was heard); the microphone is this package's
  capture, sent as PCM16 frames of 40 ms.
- The bounds: `capLimits(own, endpoint)` takes the smaller of each; `createSessionBounds(limits, onEnd)` runs the two
  clocks (`start`, `activity`, `hold`, `stop`).
- With a Content Security Policy, `connect-src` needs the provider's WebSocket origin (`wss://api.openai.com`).
- The realtime API is experimental in the AI SDK (`ai@^7.0.163`). A test imports every experimental name the engine
  uses, so an SDK update that changes one fails there first.

## See also

- [`createRealtimeHandler`](../chat/create-realtime-handler.md): the endpoint
- [Bridge tools](./bridge-tools.md)
- [Voice types](../chat/voice-types.md): `VoiceEngine`, `VoiceContext`, `VoiceSession`
