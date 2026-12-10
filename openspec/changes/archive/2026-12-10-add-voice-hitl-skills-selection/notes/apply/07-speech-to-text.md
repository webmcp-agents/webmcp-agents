# Group 7: speech to text (handoff note)

Both turns are in. Turn 1 wrote my own files; turn 2 applied every shared-file edit of section 7 (now a record of
what changed where). Nothing was run but the allowed typechecks, which are clean for my files.

## 1. Tasks

- 7.1 Done: `transcriber` and `voiceLanguage` on `AgentChatProps`; `MicButton` in the composer and the dictation model's
  `DownloadCard`; `voice.*` strings in en/ar/es; parts, tokens, CSS (level ring with a reduced-motion path), the `mic`
  icon; browser test test/dictation.browser.test.tsx (R-STT-1/2/3/5/10, dictating while a reply streams, replaced
  MicButton, the sentinel). Not run.
- 7.2 Done: microphone asked for only in `toggle()`; `microphone_*` codes worded in en/ar/es; tests in
  packages/voice/test/transcriber-privacy.browser.test.ts (page load asks nothing, deny, not found, allow + release).
- 7.3 Done: chat locale by default, `voiceLanguage` override, `unavailable` + worded reason; tests for an Arabic page
  with an English-only and a multilingual transcriber, and the override.
- 7.4 Done. 7.5 Done. 7.7 Done. 7.8 Done. 7.9 Done (exported from `@webmcp-agents/testing/chat`).
- 7.6 Done: handler exported from `@webmcp-agents/chat/server`; `/api/transcribe` served by `webAgentsChatDev`
  (`transcriptionPath`, `transcription`); vercel-api route.
- 7.10 Done: voice-input guide, four reference pages, OPTION_TYPES rows, agent-chat / chat-components / chat-parts /
  chat-messages / chat-error-codes / web-agents-chat-dev rows, chat and voice README rows, more/meta.ts, and
  docs/reference/testing/voice-mocks.md (mockTranscriber, mockSpeaker, mockVoice, mockSpeechServer). Docs check not run;
  `generate-partials.mjs` not run (chat.css has two new tokens, so the token partial is stale until it runs).
- 7.11 Deferred (manual, real hardware). 7.12 Deferred (pnpm check).

## 2. Files

Created:
- packages/voice/src/local/transcriber/{models,protocol,voxtral,engine,handle-message,transcriber,index}.ts, transcriber.worker.ts
- packages/voice/src/browser/{transcriber,index}.ts
- packages/voice/src/cloud/transcriber/{wav,transcriber,index}.ts
- packages/chat/src/server/transcription-handler.ts
- packages/chat/src/voice/{language,resource,errors,consent,draft,level,use-dictation,index}.ts
- packages/chat/src/components/MicButton.tsx
- packages/vercel-api/src/voice.ts
- packages/testing/src/chat/mock-speech-server.ts
- tests: packages/voice/test/{local-transcriber,browser-transcriber,cloud-transcriber}.test.ts,
  transcriber-privacy.browser.test.ts, fixtures/fake-transcriber.ts; packages/chat/test/{transcription-handler,
  dictation-draft}.test.ts, dictation.browser.test.tsx; packages/telemetry/test/voice.test.ts;
  packages/vercel-api/test/voice.test.ts; packages/testing/test/mock-speech-server.test.ts
- docs: docs/more/voice-input.mdx; docs/reference/voice/create-{local,browser,cloud}-transcriber.md;
  docs/reference/chat/create-transcription-handler.md; docs/_examples/shared/reference/chat/create-transcription-handler.ts

Changed (mine by the brief): packages/voice/src/index.ts and src/entries/local.ts (re-export the folders);
packages/telemetry/src/{semconv,server/runtime,server/types,server/observability,server/index}.ts (voice span);
packages/vercel-api/src/index.ts (export the route).

Changed in turn 2 (shared): packages/chat/src/customize/{types,errors,parts,tokens,en}.ts, src/locales/{ar,es}.ts,
src/components/{AgentChat,Composer,DownloadCard,icons}.tsx, src/chat.css, src/index.ts, src/server/index.ts,
src/vite/index.ts, test/no-hardcoded-strings.browser.test.tsx (the all-parts check skips `mic*`, covered by the
dictation test); packages/testing/src/chat/index.ts; apps/docs/scripts/check-docs.mjs; docs/more/meta.ts;
docs/reference/chat/{README,agent-chat,chat-components,chat-parts,chat-messages,chat-error-codes,web-agents-chat-dev}.md;
docs/reference/voice/README.md; docs/reference/testing/README.md; new docs/reference/testing/voice-mocks.md.

## 3. Public surface

### The three factories

```ts
// @webmcp-agents/voice/local
createLocalTranscriber(options?: LocalTranscriberOptions): Transcriber & { readonly model: LocalTranscriberModel }
interface LocalTranscriberOptions { model?: LocalTranscriberModel; models?: readonly LocalTranscriberModel[]; worker?: Worker | (() => Worker); label?: string }
TRANSCRIBER_CACHE_CHECK_MS = 4000
// localStorage key of the person's pick: "web-agents:local-transcriber:choice"

// @webmcp-agents/voice
createBrowserTranscriber(options?: BrowserTranscriberOptions): Transcriber   // listensItself: true, languages "any"
interface BrowserTranscriberOptions { recognition?: SpeechRecognitionClass; partials?: boolean /* true */; label?: string }
type RecognitionAvailability = "available" | "downloadable" | "downloading" | "unavailable"

createCloudTranscriber(options?: CloudTranscriberOptions): Transcriber
interface CloudTranscriberOptions {
  endpoint?: string /* "/api/transcribe" */; fetch?: typeof fetch; headers?: Record<string,string> | (() => Record<string,string>);
  vad?: VadModel | (() => VadModel | Promise<VadModel>) /* createEnergyVad() */; maxPhraseMs?: number /* 55000 */;
  languages?: VoiceLanguages /* "any" */; label?: string /* "Cloud transcription" */
}
TRANSCRIPTION_LANGUAGE_HEADER = "x-web-agents-language"; encodeWav(samples, rate); WAV_HEADER_BYTES = 44
```

Statuses and codes: local `needs-download {bytes, note?}` → `downloading {progress}` / `loading {progress}` (cached) →
`ready`; `unavailable` with `voice_needs_webgpu` (Voxtral on wasm), `voice_language_unsupported`, `voice_unavailable`
(no Worker/WASM, or < 8 GB `deviceMemory` for Voxtral); `error`. Browser: `ready | needs-download | downloading`,
`unavailable` `voice_language_unsupported` / `voice_unavailable`. Cloud: `ready`, `unavailable` `voice_not_configured`.
Errors thrown by `listen`: `VoiceError` with `code` (cloud: `voice_not_configured | voice_limit | rate_limited |
daily_limit | busy | voice_failed | network`; browser: `microphone_blocked | microphone_missing | voice_unavailable`;
local: `voice_language_unsupported | voice_failed`; `selectModel` while listening: `busy`).

### Model ids and table (`LOCAL_TRANSCRIBER_MODELS`, `transcriberModel(name)`, `DEFAULT_TRANSCRIBER_MODEL = "whisper-base"`)

| id | repo | bytes | dtype | languages | runtime | license | flags |
|---|---|---|---|---|---|---|---|
| whisper-base | onnx-community/whisper-base | 77_000_000 | q8 | en ar es (takesLanguage) | asr-pipeline | MIT | default |
| whisper-small | onnx-community/whisper-small | 249_000_000 | q8 | en ar es (takesLanguage) | asr-pipeline | MIT | |
| moonshine-base | onnx-community/moonshine-base-ONNX | 63_000_000 | q8 | en | asr-pipeline | MIT | |
| moonshine-tiny-ar | onnx-community/moonshine-tiny-ar-ONNX | 28_000_000 | q8 | ar | asr-pipeline | Moonshine AI Community License | byNameOnly |
| voxtral-realtime | onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX | 2_840_000_000 | q4f16 | en ar es fr pt hi de nl it zh ja ko ru | voxtral | Apache-2.0 | webgpuOnly |

`LocalTranscriberModelInfo = { label, brief, repo, bytes, dtype, languages, runtime, takesLanguage, license, byNameOnly?, webgpuOnly? }`.
Engine pieces exported for tests: `TranscriberEngine`, `TranscriberKit`, `createMessageHandler`, protocol types,
`voxtralGeometry`, `voxtralWindows`, `createVoxtralStream`.

### The handler (`@webmcp-agents/chat/server`, after the turn-2 export)

```ts
createTranscriptionHandler(opts?: TranscriptionHandlerOptions): (req: Request, ...host: unknown[]) => Promise<Response>
interface TranscriptionHandlerOptions {
  model?: TranscriptionModelId | ProviderTranscriptionModel;  // env WEB_AGENTS_TRANSCRIPTION_MODEL ?? DEFAULT_TRANSCRIPTION_MODEL
  env?; guard?(req); maxDurationMs? /* 60000 */; maxBytes? /* 2000000 */;
  providerOptions?: Record<string, Record<string, unknown>>; observability?: VoiceObservability; waitUntil?(p)
}
DEFAULT_TRANSCRIPTION_MODEL = "openai/gpt-4o-mini-transcribe"; TRANSCRIPTION_LIMITS = { durationMs: 60_000, bytes: 2_000_000 }
TRANSCRIPTION_LANGUAGE_HEADER; readWavHeader(bytes): { sampleRate, channels, bitsPerSample, durationMs } | null
interface VoiceSpanInfo { operation: "transcription" | "speech"; model: string; provider: string; bytes?; durationMs?; characters? }
interface VoiceObservability { voiceSpan?<T>(info: VoiceSpanInfo, fn: () => Promise<T>, request: Request): Promise<T>; flush(): Promise<void> }
```

Route: `GET` → `{ enabled, model, provider, maxDurationMs, maxBytes }`; `POST` body `audio/wav` (16-bit PCM),
header `x-web-agents-language` → `200 { text, durationMs }`. Refusals: 204 OPTIONS, 405, 403 cross-site, the guard's
response, 503 `voice_not_configured` (key named once in the server log: `[web-agents/transcription] transcription is
off: …`), 415 `bad_request` (not audio/wav), 413 `voice_too_large` / `voice_too_long`, 400 `bad_request` (not PCM WAV),
502 `voice_failed` (provider message + request id in console.error), 499 aborted. Empty WAV → `{ text: "", durationMs: 0 }`.
`VoiceObservability` is structurally what telemetry's `Observability` has (`voiceSpan(info, fn, request)`), so a
`defineObservability()` layer is passed as is; group 8's speech handler can share `VoiceSpanInfo` with
`operation: "speech"` and `characters`.

Vercel: `createVercelTranscriptionRoute({ app, env?, model?, observability? }) → { GET, POST, OPTIONS }`; env
`VOICE_RATE_LIMIT_PER_MINUTE` (40), `VOICE_RATE_LIMIT_PER_DAY` (400), `VOICE_RATE_LIMIT_GLOBAL_DAILY` (4000),
`WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS` (60); limiter prefixes `<app>:voice:minute|day|global`.

Telemetry: `observability.voiceSpan(info, fn, request)`; span name `"<transcription|speech> <model>"`; attributes
`gen_ai.operation.name`, `gen_ai.request.model`, `gen_ai.provider.name` (ATTR_PROVIDER_NAME), `webmcp.voice.audio.bytes`,
`webmcp.voice.audio.duration_ms`, `webmcp.voice.characters`; constants `SPAN_TRANSCRIPTION`, `SPAN_SPEECH`. Type
`VoiceRequestInfo` exported from `@webmcp-agents/telemetry/server`. Runtime `startCustom(name, attrs, request?, own?)`.

### Generic helpers in packages/chat/src/voice/ (groups 8 and 9 reuse them)

- `primaryLanguage(tag)`, `supportsLanguage(languages: VoiceLanguages | undefined, tag)`, `languageName(tag, locale)` (Intl.DisplayNames).
- `READY`, `useVoiceStatus(resource)`, `useVoiceModels(resource)`, `useVoiceLanguage(resource, language)` (calls
  `setLanguage` in an effect), `selectedModel(resource)`. Work on any `VoiceResource` (Transcriber, Speaker, VoiceEngine).
- `voiceErrorCode(err, fallback = "voice_failed"): ChatErrorCode | null` (null for AbortError).
- `useVoicePrepare(resource): VoicePrepare` = `{ status, card, bytes, ensure(): "ready" | "loading" | "offered" | "unavailable", whenReady(): Promise<void>, start(), cancel() }`:
  the download offer through DownloadCard; a cached selected model loads without asking; `card` is the status to show.
- `createDictationDraft(value, start?, end?) → { apply(chunk, current): { value, caret }, restore(current), touched }`.
- `LEVEL_PROPERTY = "--wa-chat-mic-level"`, `prefersReducedMotion()`, `useLevelMeter(ref, level, on)` (one rAF loop,
  writes the 0–1 level to the element's style; none under reduced motion).
- `useDictation({ transcriber, language, value, setValue, inputRef, open?, deviceId? }) → DictationControls`
  `{ available, state: "idle"|"preparing"|"listening"|"stopping", level(), toggle(), stop(), discard(), error: ChatErrorCode|null, status, languageSupported, download: VoicePrepare, announcement: { kind: "started"|"stopped"|"discarded", id } | null }`.

### MicButton

```ts
interface MicButtonProps { state: DictationState; toggle(): void; level(): number; label: string; unavailable: boolean; message: string | null; announcement: string }
micButtonProps(dictation, t, locale, language, name?): MicButtonProps
<MicButton dictation language name? />       // built-in, or ctx.components.MicButton with PartProps + MicButtonProps
<DictationDownload dictation name? />         // DownloadCard with title/privacy
```

Built-in DOM: `span[data-wa-part=mic].wa-chat__mic-wrap[data-state]` > `button[data-wa-part=micButton].wa-chat__mic`
(`aria-pressed`, `aria-disabled`, `aria-busy`, `title`) > `Icon "mic"` + `span[data-wa-part=micLevel].wa-chat__mic-level`;
`span[data-wa-part=micStatus].wa-chat__mic-status[role=alert]`; `span[data-wa-part=announcer][role=status]` (SR only).

### Wiring in the chat (turn 2)

- `AgentChatProps.transcriber?: Transcriber`, `AgentChatProps.voiceLanguage?: string` (default the chat's `locale`).
- In `AgentChat`, right after `const [draft, setDraft] = useState("")`: `dictationLanguage`, `const dictation =
  useDictation({ transcriber, language, value: draft, setValue: setDraft, inputRef, open })` and `transcriberName`
  (the selected model's label, else the transcriber's). `<Composer mic={…MicButton…} download={…DictationDownload…} />`.
- `ComposerProps.mic?: ReactNode` (rendered in `.wa-chat__field` before Send/Stop) and `download?: ReactNode` (above
  the field); a custom `components.Composer` gets both as props.
- `DownloadCardProps.title?` / `privacy?` (also on a custom `components.DownloadCard`).
- `ChatComponents.MicButton: ComponentType<PartProps & MicButtonProps>`; its `partProps` carry `data-state`.
- `webAgentsChatDev({ transcriptionPath = "/api/transcribe" | false, transcription?: TranscriptionHandlerOptions })`:
  the endpoint is served with the .env env even with a custom chat `handler`. The middleware is now a local
  `mount(at, handle)`; group 8 mounts its speech route the same way.
- `@webmcp-agents/chat` exports `MicButton`, `micButtonProps`, `DictationDownload`, `MicButtonProps` and every helper
  of packages/chat/src/voice/ (list below). `@webmcp-agents/chat/server` exports the transcription handler and types.

Where read-aloud hooks in (group 8): a second voice control belongs to a message, not the composer. Add the speaker's
hook in `AgentChat` beside `useDictation` (same block, the comment marks it), built from `useVoiceStatus`,
`useVoiceLanguage(speaker, voiceLanguage ?? t.locale)` and `useVoicePrepare(speaker)` (its `card` goes through the same
`DownloadCard` with `title`/`privacy`), and render its button from `MessageList` on assistant messages. Reuse
`LEVEL_PROPERTY`/`prefersReducedMotion` for any meter and `voiceErrorCode` for failures; the shared codes
(`voice_not_configured`, `voice_unavailable`, `voice_failed`, `microphone_*`) are already in the catalog.

### Strings, parts, tokens and codes (added in turn 2)

Strings (`voice.*`), en / ar / es:

| key | en | ar | es |
|---|---|---|---|
| voice.mic.start | Dictate | إملاء | Dictar |
| voice.mic.preparing | Starting the microphone… | جارٍ تشغيل الميكروفون… | Iniciando el micrófono… |
| voice.mic.stop | Stop dictating | إيقاف الإملاء | Dejar de dictar |
| voice.mic.stopping | Finishing the last words… | جارٍ إنهاء الكلمات الأخيرة… | Terminando las últimas palabras… |
| voice.mic.started | Listening… | جارٍ الاستماع… | Escuchando… |
| voice.mic.stopped | Stopped listening. | توقف الاستماع. | Se dejó de escuchar. |
| voice.mic.discarded | Dictation discarded. | تم تجاهل الإملاء. | Dictado descartado. |
| voice.languageUnsupported | {model} doesn't support {language}. | ‏{model} لا يدعم {language}. | {model} no admite {language}. |
| voice.download.offer | Download {model} to dictate | نزّل {model} للإملاء | Descarga {model} para dictar |
| voice.download.privacy | Speech is recognised on this device; your voice is never uploaded. | يُتعرَّف على الكلام على هذا الجهاز، ولا يُرفع صوتك أبدًا. | La voz se reconoce en este dispositivo; nunca se sube. |
| voice.download.fallbackModel | the speech model | نموذج الكلام | el modelo de voz |

Error codes (ChatErrorCode + CHAT_ERROR_CODES + `errors.<code>`):

| code | en | ar | es |
|---|---|---|---|
| microphone_blocked | Microphone access is blocked. Allow it in the browser's site settings, then try again. | الوصول إلى الميكروفون محظور. اسمح به من إعدادات الموقع في المتصفح ثم حاول مجددًا. | El acceso al micrófono está bloqueado. Permítelo en la configuración del sitio del navegador y vuelve a intentarlo. |
| microphone_missing | No microphone was found. Connect one and try again. | لم يُعثر على ميكروفون. وصّل واحدًا ثم حاول مجددًا. | No se encontró ningún micrófono. Conecta uno y vuelve a intentarlo. |
| microphone_insecure | Dictation needs a secure page (https). | يتطلب الإملاء صفحة آمنة (https). | El dictado necesita una página segura (https). |
| microphone_failed | The microphone couldn't start. Try again. | تعذّر تشغيل الميكروفون. حاول مجددًا. | No se pudo iniciar el micrófono. Vuelve a intentarlo. |
| voice_not_configured | Voice isn't set up on this site. | الصوت غير مُعدّ على هذا الموقع. | La voz no está configurada en este sitio. |
| voice_language_unsupported | Dictation doesn't support this language here. | الإملاء لا يدعم هذه اللغة هنا. | El dictado no admite este idioma aquí. |
| voice_needs_webgpu | This speech model needs WebGPU, which this browser doesn't have. | يتطلب نموذج الكلام هذا WebGPU، وهو غير متوفر في هذا المتصفح. | Este modelo de voz necesita WebGPU, que este navegador no tiene. |
| voice_unavailable | Speech recognition isn't available in this browser. | التعرّف على الكلام غير متاح في هذا المتصفح. | El reconocimiento de voz no está disponible en este navegador. |
| voice_limit | That was too long to transcribe at once. Pause between sentences. | كان ذلك أطول من أن يُفرَّغ دفعة واحدة. توقّف بين الجمل. | Fue demasiado largo para transcribirlo de una vez. Haz pausas entre frases. |
| voice_failed | Dictation failed. Try again. | فشل الإملاء. حاول مجددًا. | El dictado falló. Vuelve a intentarlo. |

(`busy`, `rate_limited`, `daily_limit`, `network` exist already.) Group 8 may add `speech_language`; no overlap.

Parts (CHAT_PARTS): `mic`, `micButton`, `micLevel`, `micStatus`. Icon: `IconName` + `"mic"`. Theme tokens are in `THEME_GROUPS.color`.
Tokens (ChatTheme): `color.micActive` → `--wa-chat--color-mic-active` (default `var(--wa-chat--color-danger)`),
`color.micLevel` → `--wa-chat--color-mic-level` (default `var(--wa-chat--color-accent)`). The runtime level is
`--wa-chat-mic-level` (0–1), set on `.wa-chat__mic-level` by `useLevelMeter`; it is not a theme token.

### Review fixes (turn 2, after the speech-to-text review)

All eight readings checked against the code and found right; each fixed, each with a test (not run).

1. Transcripts on the app's telemetry: `transcribe` now gets `telemetry: VOICE_CALL_TELEMETRY` (`{ recordInputs:
   false, recordOutputs: false }`, exported from transcription-handler.ts and `@webmcp-agents/chat/server`). In ai@7 a
   call's flags reach every integration, global ones included, so this is what the chat's `withoutContent` proxy
   achieves (that helper lives in telemetry and only exists because the layer's own integrations do record content;
   a voice call has none of the layer's). Group 8: pass `telemetry: VOICE_CALL_TELEMETRY` to `generateSpeech`.
   Test: "hands the app's registered AI SDK integrations no transcript".
2. GET logs the missing key once (`logOnce`, shared with POST). Test: "names a missing key on GET too".
3. New option `beforeProvider(req, { model, bytes, durationMs, language })`, run after every check, right before
   the provider. vercel-api moves `budgetGuard` there. Test (vercel-api): "spends the daily budget only on phrases the
   provider is called for"; (chat) "asks beforeProvider only for a phrase that passed every check".
4. Browser transcriber: `signal.aborted` checked after each await and right before `start()`. Test: "never starts
   recording when Stop comes while the language is checked".
5. Provider errors masked before the span: `maskedProviderError(err, env)` (keeps `name` and `responseHeaders`),
   applied in the handler's `run` and again in telemetry's `voiceSpan` with the layer's env. Group 8: wrap
   `generateSpeech` the same way. Tests: chat "masks a provider key the provider echoes…", telemetry "a provider error
   that echoes its key reaches the span masked".
8. Local transcriber: `terminate()` settles every pending request with `{ type: "error", name: "AbortError", id: -1 }`
   (a worker crash still delivers its own error first). `prepare()` rejects with an AbortError. Test: "settles a
   download's prepare() when another model is chosen mid-download".
9. Cloud transcriber: a refused phrase fails the queue and aborts the other requests at once; `send` posts nothing
   after a failure. The chat's `useDictation` stops the microphone in its `finally`. Test: "ends the dictation as soon
   as a phrase is refused".
10. Browser partials: the non-final results of one event are joined (space) into one partial. Test: "joins the
   non-final results of one event into one partial".

Docs: create-transcription-handler.md gains the `beforeProvider` row and the two helpers; chat README row lists them.

## 4. Choices and deviations

- D30 says the cloud transcriber cuts phrases with "the same VAD" as on-device: it defaults to the energy detector on
  the main thread (no download, no peer) and takes Silero through `vad: () => loadSileroVad()`. Documented.
- Whisper and Moonshine load `q8` on both WebGPU and WASM (one dtype, one cache entry per model). Voxtral `q4f16`.
- Voxtral Realtime streams one phrase per dictation (partials while speaking, one final at stop); its window geometry
  is derived from the processor (`voxtralGeometry`) rather than hard-coded.
- Voxtral needs WebGPU and `navigator.deviceMemory >= 8` where the browser reports it; there is no page-claim lock.
- `moonshine-tiny-ar` is selected only when named as `model`; listing it in `models` only offers it in the picker
  (and the remembered pick is honoured only among `models`). A list with only that model selects it: the app named it.
- The handler has no session option of its own: the guard is the hook (vercel-api composes origin, per-IP and budget).
  The budget guard runs in `guard`, so it also counts POSTs later refused as malformed.
- `VoiceObservability` is declared in chat (structural), so chat does not import telemetry.
- The chat also checks `supportsLanguage` itself (`DictationControls.languageSupported`), so a transcriber without
  `setLanguage` still disables the button for a language it lacks.
- `mockSpeechServer` is a new file beside group 6's voice mocks; group 8 adds its speech route to it.
- Tests that need no real page (browser and cloud transcriber) are Node tests with stand-ins; the microphone,
  `fetch`-privacy and worker-in-page checks are in transcriber-privacy.browser.test.ts.

## 5. Unverified or fragile

- No test was run. Most likely to need adjusting: `dictation.browser.test.tsx` (depends on the turn-2 wiring: where
  `MicButton` sits, the announcer text "Listening…", `until` timings, the sentinel `toHaveNoHardcodedText` over the
  new parts); `cloud-transcriber.test.ts` (energy VAD thresholds on a 0.3 sine; the "first phrase before second ends"
  poll); `local-transcriber.test.ts` (`settled()` relies on status identity; Node's `MessageEvent`).
- telemetry/test/voice.test.ts warms the layer with one call (the first request only starts the build); the
  unsampled case assumes parent-based sampling of a `-00` traceparent.
- transcriber-privacy "allow" case uses a MediaStreamDestination stream as the microphone inside a trusted click.
- The `voxtral` runner was written against transformers.js 4.3.2's classes; never run against the real model (7.11).

## 6. Dependencies

None new. voice already peers `@huggingface/transformers`; chat's `ai` provides `transcribe`. Voice tests import
`@webmcp-agents/testing` (root devDependency, as other packages do).

## 7. Pending edits in others' files

None left: items 1–15 of turn 1 are applied (section 2 lists the files). Still to run at the end of the change:
`node apps/docs/scripts/generate-partials.mjs` (the chat token table gains `color.micActive`, `color.micLevel`).

Typecheck after the review fixes: voice, chat, telemetry, vercel-api and testing are all clean.

## 8. Fix pass (tests run by file, twice, green)

- dictation.browser.test.tsx, 5 failures, all in the tests; the code was right:
  - "Listening…" / "Stopped" read as `''`: the chat now has several `announcer` parts (its own, read-aloud's, the mic's), and `chat.part("announcer")` took the first. The test now reads the mic's own region.
  - Close timed out: at 414 px the open panel covers the launcher. The test now presses the panel's `close` part. The microphone is released on close and on unmount (both asserted, both pass).
  - The Arabic press timed out: Playwright treats `aria-disabled` as disabled. The test now uses `{ force: true }`, still a trusted press.
  - Sentinel: the dictated "hello" in the textarea is the person's text. The test now uses `allow: ["hello"]`, which is the matcher's own documented use.
- telemetry voice.test.ts "unsampled": the test was wrong. The layer samples by its own sampler; a page that sends its flag unset gets the server's spans in their own trace (runtime.ts, same as chat). The test now sets `sampling: { type: "never" }`. No code change.
- engine.browser.test.ts semconv snapshot: updated (`-u`, that test only). Additions only: `ATTR_PROVIDER_NAME` (`gen_ai.provider.name`), `ATTR_VOICE_AUDIO_BYTES` (`webmcp.voice.audio.bytes`), `ATTR_VOICE_AUDIO_DURATION_MS` (`webmcp.voice.audio.duration_ms`), `ATTR_VOICE_CHARACTERS` (`webmcp.voice.characters`), `SPAN_SPEECH` (`speech`), `SPAN_TRANSCRIPTION` (`transcription`). No quote attribute was in the diff. R-RED-9 names no keys, and no docs/observability page lists voice spans yet: a doc gap.
- local-transcriber "cancels a download": the test aborted before the download started (`prepare()` throws at its `signal.aborted` check, so there is no worker to stop). The test now aborts while the download is under way. No code change.

## 9. Lazy probe (browser transcriber)

The probe was eager: `setLanguage` (called by the chat at mount) ran `SpeechRecognition.available`, which kills the renderer in Playwright's `chrome-headless-shell`. Now nothing calls `available()` or `install()` before the person's first press. An unprobed language reads `ready` by feature detection alone. The first `listen()` probes once and keeps the answer in `tags`. If the pack is downloadable, the status turns `needs-download` and `listen` throws. `useDictation` then sees that status and calls `download.ensure()`, so the card asks for consent instead of showing an error. The trade-off: on that first press the chat's own level capture opens the microphone briefly before the card shows. Nothing is fetched or recorded by recognition. R-STT-4 already puts the permission prompt on the first press. No R-STT scenario requires `needs-download` before a press. Tests: browser-transcriber.test.ts (mount asks nothing, probes once on the first press) and browser-transcriber.chat.browser.test.tsx (the chat mounts with an `available` that throws or hangs; the first press offers the card, installs nothing, and the second press doesn't probe again). Docs: create-browser-transcriber.md (status row + note) and voice-input.mdx.
