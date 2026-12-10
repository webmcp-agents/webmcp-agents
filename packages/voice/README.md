# @webmcp-agents/voice

Voice for [`@webmcp-agents/chat`](../chat): dictate into the message box, hear replies read aloud, and talk with the
agent hands-free while it works the page's tools under the cursor. Every piece implements the chat's own contracts
(`Transcriber`, `Speaker`, `VoiceEngine`), so the chat's download card and model picker work for speech too.

```sh
pnpm add @webmcp-agents/voice
```

| Entry | What | Optional peer |
| --- | --- | --- |
| `@webmcp-agents/voice` | the browser's on-device recognition, the app's speech endpoints, the cascade voice mode, the audio and voice-detection modules | none |
| `@webmcp-agents/voice/local` | on-device transcription and speech in Web Workers | `@huggingface/transformers`, `onnxruntime-web` |
| `@webmcp-agents/voice/realtime` | voice mode on a hosted speech-to-speech model | none (the app passes the provider's realtime model) |
| `@webmcp-agents/voice/elevenlabs` | voice mode on an ElevenLabs agent | `@elevenlabs/client` |

Nothing asks for the microphone before the person presses a button, nothing downloads before they agree, and no
provider key reaches the browser.

## Docs

- [Reference](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/reference/voice/README.md)
