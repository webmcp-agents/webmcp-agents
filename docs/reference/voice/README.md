---
slug: reference/voice
description: "Voice for @webmcp-agents/chat: speech to text, text to speech and a spoken conversation, in the browser or through a provider."
---

# `@webmcp-agents/voice`

Voice for [`@webmcp-agents/chat`](../chat/README.md): the person speaks instead of typing, hears replies read aloud,
or talks with the agent while it works the page. Every engine implements a contract from the chat package
([Voice types](../chat/voice-types.md)): a `Transcriber` (speech to text), a `Speaker` (text to speech) or a
`VoiceEngine` (a whole spoken conversation), so the chat takes any of them, yours included.

With an agent server whose `voice` option turns a feature on, the chat needs no engine from you: it loads this
package's cloud transcriber and speaker, and its realtime engine for voice mode, from the server's manifest, so
install the package and nothing else. Create an engine yourself to run on the device (`/local`, the cascade) or to set
its options; the one you pass wins over the server's.

Experimental. This page lists what the package holds today: the audio and voice-activity building blocks every engine
shares. The engines themselves follow in the next releases.

```bash
pnpm add @webmcp-agents/voice @webmcp-agents/chat
```

`@webmcp-agents/chat` is a peer dependency. The rest are optional peers, loaded only by the entry that needs them:
`@huggingface/transformers` and `onnxruntime-web` (on-device models, the Silero voice detector),
`@elevenlabs/client` (`/elevenlabs`). Voice mode on the agent server's realtime model loads the provider's AI SDK
package (`@ai-sdk/openai` or `@ai-sdk/google`) on the person's press: install the one your server names.

## Entry points

| Import | What |
|---|---|
| `@webmcp-agents/voice` | The browser's own speech engines, the cloud transcriber and speaker (through your server), the cascade, and the shared audio and voice-activity helpers below. Needs no optional peer. |
| `@webmcp-agents/voice/local` | On-device speech to text and text to speech (transformers.js, in a worker). |
| `@webmcp-agents/voice/realtime` | A hosted realtime conversation (a provider's speech-to-speech model, with a short-lived credential from your server). |
| `@webmcp-agents/voice/elevenlabs` | An ElevenLabs agent as a voice engine. |

The server side (transcription, speech and realtime credentials) lives in `@webmcp-agents/chat/server`:
[`resolveModel`](../chat/resolve-model.md) lists the voice model ids, the providers that serve each kind and their
keys.

## API

| API | What it is |
|---|---|
| [`openMicrophone`](./open-microphone.md) | The microphone as 16 kHz mono frames, with a level meter and one `stop()` that always releases the device. Includes `MicrophoneError`, `releaseStream`. |
| [`createPlayback`](./create-playback.md) | A gapless playback queue that a barge-in silences at once. |
| [`createVoiceDetector`](./voice-detector.md) | Cuts audio into phrases (Silero or a loudness fallback). Includes `detectPhrases`, `loadSileroVad`, `transformersSileroKit`, `createEnergyVad`. |
| [`createLocalTranscriber`](./create-local-transcriber.md) | Dictation with Whisper, Moonshine or Voxtral Realtime on the device (`/local`). |
| [`TranscriberEngine`](./transcriber-engine.md) | The on-device transcriber's worker side, for an app that builds `createLocalTranscriber`'s `worker` itself (`/local`). Includes `createMessageHandler`, `createVoxtralStream`, `voxtralGeometry`, `voxtralWindows`. |
| [`createBrowserTranscriber`](./create-browser-transcriber.md) | Dictation with the browser's own on-device recognition. |
| [`createCloudTranscriber`](./create-cloud-transcriber.md) | Dictation with a hosted model, phrase by phrase through your endpoint. |
| [`createLocalSpeaker`](./create-local-speaker.md) | Read-aloud with Supertonic 3 on the device, 31 languages (`/local`). Includes `LOCAL_SPEECH_MODELS`, `localSpeechModelFor`, `SUPERTONIC_VOICES`, `SUPERTONIC_LANGUAGES`. |
| [`createCloudSpeaker`](./create-cloud-speaker.md) | Read-aloud with a hosted voice, sentence by sentence through your endpoint. Includes `decodeWav`. |
| [`createRealtimeVoice`](./create-realtime-voice.md) | Deprecated: the chat builds it from the agent server's manifest. Voice mode on a hosted speech-to-speech model (OpenAI or Google; `xai/` models are not enabled yet), with a credential from your endpoint (`/realtime`). Includes `confirmationLine`, `capLimits`, `createSessionBounds`, `DEFAULT_SESSION_LIMITS`, `MAX_DRAIN_MS`, `createSdkConnection`. |
| [`createElevenLabsVoice`](./create-eleven-labs-voice.md) | Voice mode on your ElevenLabs agent over WebRTC, with a token from your endpoint; the agent's model and prompt are ElevenLabs' (`/elevenlabs`). Includes `elevenLabsConfirmationNote`, `DEFAULT_ELEVENLABS_ENDPOINT`, `ELEVENLABS_CLIENT_PACKAGE`, `ELEVENLABS_REPLY_WAIT_MS`. |
| [`createCascadeVoice`](./create-cascade-voice.md) | Voice mode from a transcriber, the chat's own agent and a speaker: the phrase becomes the person's message, the reply is spoken as it streams, talking over it stops it. Includes `CASCADE_DEFAULTS`, `CascadeVoice`. |
| [Bridge tools](./bridge-tools.md) | `page_tools` and `call_page_tool`, which every hosted session gets to reach the page's current tools (`/realtime`). Includes `BRIDGE_TOOLS`, `BRIDGE_INSTRUCTIONS`, `runBridgeTool`, `pageTools`, `mayCall`, `resultForModel`. |
| [`splitSentences`](./split-sentences.md) | A reply cut into sentences to speak, whole or as it streams. Includes `createSentenceSplitter`, `sentencesOf`, `speakableText`. |
| [`speakSentences`](./speak-sentences.md) | The streaming contract every speaker keeps: the next sentence synthesised while one plays, stop abandons synthesis. |
| `createResampler`, `createFramer`, `levelOf`, `createAsyncQueue` | The pure helpers the three use: any rate to 16 kHz, fixed-size frames, a 0–1 level from dBFS, a push-to-pull queue. |
| `SPEECH_SAMPLE_RATE`, `SPEECH_FRAME_SIZE`, `CAPTURE_CONSTRAINTS` | 16000, 512, and the echo cancellation, noise suppression and gain control every capture asks for. |

## See also

- [Voice types](../chat/voice-types.md), the contracts
- [`resolveModel`](../chat/resolve-model.md), voice models on the server
- [`@webmcp-agents/chat`](../chat/README.md)
