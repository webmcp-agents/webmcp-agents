# Group 8: Text to speech (handoff, turn 2 + review fixes)

## 1. Tasks

- 8.1 done: desk spike in `notes/kokoro-spike.md`, verdict NO-GO. The only browser phonemizer for Kokoro (`phonemizer`,
  used by `kokoro-js`) embeds eSpeak NG compiled to WASM, GPL-3.0; and `kokoro-js` ships English voices only. R-TTS-5
  (`specs/text-to-speech/spec.md`) and D32 (`design.md`) now send every on-device language to Supertonic 3.
- 8.2 done (turn 2): read-aloud in `<AgentChat>`, surface in 3.6; browser tests in
  `packages/chat/test/read-aloud.browser.test.tsx` (R-TTS-1, 2, 3, 6, 9, 10, the Arabic refusal and the sentinel).
- 8.3 done: sentence splitter + streaming contract, unit tests with an injected synthesiser.
- 8.4 dropped by the spike (no Kokoro engine).
- 8.5 done: Supertonic 3 engine on onnxruntime-web, Cache API store, chunking, ten voices, WebGPU then WASM; unit tests
  with an injected kit and in-memory assets, no download.
- 8.6 done: `createLocalSpeaker({ model: "auto" })`; tests for en, es, ar, an unsupported tag, a forced model.
- 8.7 done: `createCloudSpeaker`, `createSpeechHandler`, the dev route (`webAgentsChatDev` `speechPath` / `speech`) and
  the Vercel route (`createVercelSpeechRoute`, tests in `packages/vercel-api/test/voice.test.ts`).
- 8.8 done: `packages/voice/test/local-speaker-network.test.ts` (real worker-side router, engine and asset store over a
  stubbed `fetch`; no request carries the text).
- 8.9 done: the handler's `observability` option opens a `speech <model>` span (model, provider, characters; never
  the text); test in `packages/telemetry/test/voice.test.ts` and `speech-handler.test.ts`.
- 8.10 done: pages, meta, README rows, `OPTION_TYPES`, the chat reference rows (props, components, parts, messages,
  error codes), `web-agents-chat-dev.md`, `create-playback.md` (`ahead`).
- 8.11 deferred (manual). Its wording says "English (Kokoro)": after the no-go, read English with Supertonic 3.
- 8.12 deferred (the final run).

## 2. Files

Created:

- `packages/voice/src/local/speaker/`: `sentences.ts`, `stream.ts`, `codes.ts`, `models.ts`, `assets.ts`,
  `supertonic.ts`, `protocol.ts`, `handle-message.ts`, `speaker.worker.ts`, `backend.ts`, `local-speaker.ts`,
  `index.ts` (replaced group 6's placeholder).
- `packages/voice/src/cloud/speaker/`: `decode.ts`, `cloud-speaker.ts`, `index.ts` (replaced the placeholder).
- `packages/voice/test/`: `sentences.test.ts`, `speak-sentences.test.ts`, `supertonic.test.ts`, `local-speaker.test.ts`,
  `local-speaker-network.test.ts`, `cloud-speaker.test.ts`.
- `packages/chat/src/server/speech-handler.ts`, `packages/chat/test/speech-handler.test.ts`.
- Docs: `docs/more/read-aloud.mdx`; `docs/reference/voice/create-local-speaker.md`, `create-cloud-speaker.md`,
  `split-sentences.md`, `speak-sentences.md`; `docs/reference/chat/create-speech-handler.md`;
  `docs/_examples/shared/reference/chat/create-speech-handler.ts`.
- `notes/kokoro-spike.md`.

Changed: `specs/text-to-speech/spec.md` (R-TTS-5), `design.md` (D32). `packages/voice/package.json` already had
`onnxruntime-web` (optional peer `>=1.30`, dev `^1.31.1`); nothing added.

## 3. Public surface (exact)

### 3.1 `@webmcp-agents/voice/local`

```ts
createLocalSpeaker(options?: LocalSpeakerOptions): LocalSpeaker

interface LocalSpeakerOptions {
  model?: "auto" | LocalSpeechModelId;   // default "auto"
  voice?: SupertonicVoice;                // default "F2"
  language?: string;                      // default: the chat's locale (setLanguage)
  steps?: number;                         // default 5
  speed?: number;                         // default 1.05
  lookahead?: number;                     // default 1
  worker?: WorkerLike | (() => WorkerLike);
  backend?: LocalSpeechBackend;           // tests: { cached, load, synthesize, dispose }
  id?: string;                            // default "local-speaker"
  label?: string;
}
interface LocalSpeaker extends Speaker { readonly model: LocalSpeechModelId | undefined; readonly voice: SupertonicVoice; dispose(): void }

type LocalSpeechModelId = "supertonic-3";
LOCAL_SPEECH_MODELS: Record<LocalSpeechModelId, LocalSpeechModelInfo>   // label, brief, bytes, languages, voices, defaultVoice, license
localSpeechModelFor(language: string): LocalSpeechModelId | undefined
SUPERTONIC_REPO = "Supertone/supertonic-3"
SUPERTONIC_VOICES = ["F1".."F5","M1".."M5"]; DEFAULT_SUPERTONIC_VOICE = "F2"
SUPERTONIC_LANGUAGES = ar bg cs da de el en es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi (31)
types: LocalSpeechBackend, LocalSpeechRequest, WorkerLike, LocalSpeechModelInfo, SupertonicLanguage, SupertonicVoice, SupertonicDevice
```

Size: 398,361,202 bytes for the four ONNX models + config, plus about 292 KB per voice (`bytes` in `needs-download`
is model + one voice, 398.6 MB). Weights from `https://huggingface.co/Supertone/supertonic-3/resolve/main`, cached in
Cache API `web-agents:supertonic-3`.

Status: `needs-download { bytes }` → (prepare) `downloading { progress }` → `ready`; a cached model reports `ready`
and shows `loading { progress }` while the first `speak` reads it; `unavailable { reason, code: "speech_language" }`
for a language Supertonic 3 does not speak (or a forced model that does not); `error` when loading failed.
`selectModel` while speaking rejects with code `busy`. `speak` before download throws `speech_failed`.

### 3.2 `@webmcp-agents/voice` (`.`)

```ts
createCloudSpeaker(options?: CloudSpeakerOptions): Speaker
interface CloudSpeakerOptions {
  endpoint?: string;                    // "/api/speech"
  languages?: VoiceLanguages;           // "any"
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  fetch?: typeof fetch;
  decode?: AudioDecoder;                // (bytes, mediaType) => Promise<{ samples: Float32Array; sampleRate: number }>
  lookahead?: number;                   // 1
  maxChars?: number;                    // 300
  id?: string;                          // "cloud-speaker"
  label?: string;
}
decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number }

// sentence tools (also for group 9's cascade)
splitSentences(text: string, options?: SentenceOptions): string[]
createSentenceSplitter(options?: SentenceOptions): SentenceSplitter   // { push(delta): string[]; flush(): string[] }
sentencesOf(text: string | AsyncIterable<string>, signal?: AbortSignal, options?): AsyncGenerator<string>
speakableText(markdown: string): string
SENTENCE_MAX_CHARS = 300
speakSentences(input: SpeakerSpeakInput, synthesize: SentenceSynthesizer, options?: SpeakSentencesOptions): AsyncGenerator<SpeechChunk>
type SentenceSynthesizer = (sentence: string, signal: AbortSignal) => SpeechChunk | SpeechChunk[] | void | Promise<…>
interface SpeakSentencesOptions extends SentenceOptions { lookahead?: number }   // 1
```

Both speakers set `createPlayback: () => createPlayback()`.

### 3.3 `@webmcp-agents/chat/server` (after the pending export)

```ts
createSpeechHandler(opts?: SpeechHandlerOptions): (req: Request, ...host: unknown[]) => Promise<Response>
DEFAULT_SPEECH_MODEL = "openai/gpt-4o-mini-tts"; SPEECH_MAX_CHARS = 1000
interface SpeechHandlerOptions { model?: SpeechModelId | ProviderSpeechModel; voice?; instructions?; speed?; outputFormat?;
  maxChars?; guard?(req); beforeProvider?(req, ctx: SpeechRequestContext); env?; redact? }
interface SpeechRequestContext { characters: number; language?: string; model: string }
env: WEB_AGENTS_SPEECH_MODEL (default model); provider keys as for chat (OPENAI_API_KEY, ELEVENLABS_API_KEY,
DEEPGRAM_API_KEY, MISTRAL_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY)
```

Route: `GET` → `{ enabled, model, provider, maxChars }`; `POST { text, language? }` → audio (`content-type` the
provider's, `cache-control: no-store`, `x-speech-model`). Refusals `{ error, message? }`: 503 `voice_not_configured`,
413 `speech_too_long` (characters counted by code point, and bodies over 16 KB), 415/400 `bad_request`, 403
`forbidden` (cross-site), 405 `method_not_allowed`, provider failures by `describeModelError` code (429
`rate_limited`/`provider_limit`, 413 `request_too_large`, 503 `busy`, else 502), 499 when the client aborted.

### 3.4 Error codes (to add to `ChatErrorCode`; cast in `packages/voice/src/local/speaker/codes.ts` until then)

`voice_not_configured` (shared with group 7), `speech_language`, `speech_too_long`, `speech_failed`.

### 3.5 Language map

`auto`: a primary subtag in `SUPERTONIC_LANGUAGES` → `supertonic-3`; anything else → `unavailable`
(`speech_language`). No Kokoro.

### 3.6 Chat surface (turn 2, written)

- `AgentChatProps.speaker?: Speaker`; `voiceLanguage` now also picks the read-aloud language.
- `useReadAloud({ speaker, language, open })` → `ReadAloudControls { available, activeId, state, stateOf(id),
  toggle(message), stop(), error, status, languageSupported, download, announcement }`; `canReadAloud(message)`,
  `spokenText(message)` (text parts only, minus a delegate's repeated answer). In `packages/chat/src/voice/read-aloud/`.
- Components: `ReadAloud` (replaceable, `ChatComponents.ReadAloud`, props `{ message, state, toggle, label, hint,
  unavailable, failure }`), `ReadAloudDownload` (group 7's `DownloadCard`), `readAloudProps`.
- Parts: `readAloud`, `readAloudButton` (`data-state` idle|preparing|playing, `aria-pressed`), `readAloudStatus`.
- Strings `voice.read.{start, preparing, stop, started, stopped, generated, unsupported, offer, privacy}` in en/ar/es;
  errors `speech_language`, `speech_too_long`, `speech_failed` in `ChatErrorCode` + `CHAT_ERROR_CODES`.
- Token `color.readAloudActive` (`--wa-chat-color-read-aloud-active`); icon `speaker`.
- Stops on a second press, another message's press, send, new chat, close, unmount. Never plays on its own: after a
  download, reading needs a second press (R-TTS-9).
- Server: `createSpeechHandler` etc. exported from `/server`; `webAgentsChatDev` serves `/api/speech`;
  `createVercelSpeechRoute({ app, env?, model?, voice?, observability? })` (env limits `SPEECH_RATE_LIMIT_PER_MINUTE`
  60, `_PER_DAY` 600, `_GLOBAL_DAILY` 6000, `WEB_AGENTS_SPEECH_MAX_CHARS` 1000).
- Testing kit: `mockSpeechModel`, `MockSpeechAnswer`, `speechRequest`, and `mockSpeechServer`'s speech route
  (`speech`, `speechOptions`, `speechPath`, `speechModel`).

### 3.7 Review fixes (all five readings checked against the code: correct)

1. Spoken text reached telemetry: `generateSpeech` now gets `telemetry: VOICE_CALL_TELEMETRY`. Test: "hands the app's
   registered AI SDK integrations no spoken text".
2. Missing key never named on GET: GET now `warnOnce`s the variable. Test: "names a missing key on GET too".
3. Budget before validation: `beforeModel` renamed `beforeProvider`, runs after model resolution right before the
   call; the Vercel route spends its budget there. Provider errors go through `maskedProviderError` before the span and
   the log (status still read from the original). Tests: "asks beforeProvider only for a request that passed every
   check", "masks a provider key … and records a span", and the Vercel budget test.
4. (defect 6) Lookahead ran ahead of playback: two causes. `speakSentences` freed a slot when audio arrived (now when
   the reader asks for more), and `createPlayback().play` pulled its source at once (now waits until less than
   `ahead`, default 0.5 s, is scheduled). Tests: `speak-sentences.test.ts` (window held), `audio.browser.test.ts`
   (pulls as it plays), `cloud-speaker.test.ts` (20 sentences → 2 requests until the next pull).
5. (defect 7) On-device speaker hung after a worker error: the worker is terminated and cleared, pending requests fail
   `speech_failed`, and the speaker forgets the loaded model so the next press loads again. Test:
   `local-speaker-recovery.test.ts`.

## 4. Choices and deviations

- Kokoro dropped (8.1); every on-device language is Supertonic 3. The docs say why.
- A cached model reports `ready` and loads on the first `speak` (`loading`), not `downloading` (R-TTS-6). The cache
  check runs on the main thread (Cache API), so asking starts no worker.
- The sentence tools live under `local/speaker/` but are exported from `.` (through `cloud/speaker/index.ts`), so the
  hosted speaker, the cascade and custom speakers share one splitter.
- The cloud speaker's per-request cap is 300 characters (one sentence piece); the server's 1,000 is the hard limit.
- Markdown is reduced to words before speaking (`speakableText`): link targets, emphasis, code fences and bullets go.

## 5. Unverified or fragile

- None of the tests has run (brief). Most likely to fail: `supertonic.test.ts` sample counts (float math on
  duration × sample rate; chosen values avoid it), and `local-speaker-network.test.ts`, which relies on a stubbed
  global `fetch` and an in-memory `caches`.
- The Supertonic port is checked against the demo's tensor names by reading, never on real weights (8.11).
- `generate-partials.mjs` not run (brief): the token table is stale until someone runs it (new `readAloudActive`).
- 8.11's wording says "English (Kokoro)": after the no-go, English is read by Supertonic 3.
- Typecheck (voice, chat, telemetry, vercel-api, testing): clean in my files. Left, not mine: chat's `VoiceControl.tsx`
  (group 9) and voice's `test/cascade.chat.browser.test.ts` (`@webmcp-agents/core` not a voice dependency; group 9).

## 6. Dependencies

None new. `onnxruntime-web` was already an optional peer and a devDependency of `@webmcp-agents/voice`.

## 7. Pending edits in others' files

None. Everything turn 1 listed here is written (see 3.6 and 8.10).

## 8. Fix pass (tests run)

Both files pass twice in a row: `packages/chat/test/read-aloud.browser.test.tsx` (14/14) and
`packages/voice/test/audio.browser.test.ts` (8/8). The kit's `voice-mocks.test.ts` still passes (11/11).

- Three tests failed on `speeches[0].interrupted` staying false: "plays on the press…", "another message's press…" and
  "sending a message stops it". The cause was the testing kit's `mockSpeaker`, not the chat. The flag was only set when
  the generator resumed and saw the abort, but a playback that stops calls `return()` on the suspended generator.
  Fix in `packages/testing/src/chat/mock-speaker.ts`: a `try/finally` marks the speech interrupted whenever it ends
  before the last sentence.
- "closing the chat stops it": the test clicked `.wa-chat__launcher`, which is hidden while the panel is open. It now
  uses the panel's own close button (`chat.part("close")`). The behaviour is unchanged.
- "Arabic page…" and "the sentinel": Playwright refuses to click an `aria-disabled` button. The tests now press it
  from the keyboard (focus + Enter, still trusted). The code was right: an unavailable press says why.
- `audio.browser.test.ts` "play() pulls its source only as fast as it plays…": a test bug. `second(6_000)` is one
  second at 6 kHz, not a quarter second, so one pull was correct. The chunks are now 6,000 samples at 24 kHz. The
  playback code is unchanged, and lookahead holds.
- The wiring after groups 4, 5 and 9 was checked by reading the code: `MessageList` still renders `ReadAloud` on a
  finished assistant message with text, and nowhere else; voice mode hides it.
