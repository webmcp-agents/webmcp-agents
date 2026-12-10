# Group 12: registry voice blocks and examples (handoff note)

Nothing was run except the allowed typechecks (results in section 5).

## 1. Tasks

- 12.1 Done: `agent-live-waveform`, `agent-waveform`, `agent-bar-visualizer`, `agent-voice-button`, `agent-mic-selector` in
  `registry/default/`, with `registry.json` entries. Registry build and tests were not run (deferred).
- 12.2 Done: `agent-speech-input` (on `useDictation`) and `agent-conversation-bar` (on `useVoiceMode`), both wired into the
  `agent-chat` block behind `transcriber` / `voice` / `voiceLanguage`. Block tests are in `registry/test/voice-blocks.test.ts`
  (Node, using the kit's `mockTranscriber` and `mockVoice`). Not run.
- 12.3 Not mine: the orchestrator copies the blocks (list in section 7).
- 12.4 Done: Next.js has voice input and voice mode in the block chat, routes `app/api/{transcribe,speech,realtime}`,
  taint for the speech-only keys, `.env.example` lines, and `e2e/voice.spec.ts` (fake media device, stubbed endpoints).
  `next build` and e2e were not run.
- 12.5 Done: flights has dictation (`createBrowserTranscriber`), read-aloud (`createLocalSpeaker`) and `e2e/voice.spec.ts`.
  Not run.
- 12.6 Done: the "Voice blocks" section in `docs/more/shadcn-chat-blocks.mdx` (install commands, attribution, props),
  and `docs/examples/nextjs.mdx` and `docs/examples/skyline.mdx` updated. Docs check not run.
- 12.7 Deferred (`pnpm check`).
- Review fixes B1–B4: done, each with a block test in `registry/test/voice-blocks.test.ts` (not run).
  - B1: the speech input's press now always reaches `toggle()` except while stopping (`pressMic`), so an unavailable
    transcriber says why.
  - B2: the voice button is pressable while preparing and `aria-disabled` only while processing. It never sets native
    `disabled` for a state.
  - B3: the bar visualizer polls the level only while listening; speaking is a level-free wave.
  - B4: the download card has the "starting" phase.

## 2. Files

Created:
- `registry/default/agent-{live-waveform,waveform,bar-visualizer,voice-button,mic-selector,speech-input,conversation-bar}/<name>.tsx`
- `registry/test/voice-blocks.test.ts`
- `examples/nextjs/app/api/{transcribe,speech,realtime}/route.ts`, `examples/nextjs/webmcp-agents/voice/index.ts`,
  `examples/nextjs/e2e/voice.spec.ts`
- `examples/flights/src/webmcp-agents/voice.ts`, `examples/flights/e2e/voice.spec.ts`

Changed:
- `registry/registry.json` (7 items; agent-chat gains `./agent-speech-input.json`, `./agent-conversation-bar.json`)
- `registry/default/agent-chat/agent-chat.tsx` (voice props and wiring)
- `registry/tsconfig.json` (paths for the 7 blocks, `cn`, `@webmcp-agents/testing/chat`, `react-dom/client`)
- `registry/vitest.config.ts` (aliases `cn` → `examples/ui/node_modules/cn/dist/index.js`, `@webmcp-agents/testing/chat` → source)
- `registry/test/blocks-i18n.test.ts` (BLOCKS += the 7; the createTranslator check covers mic-selector, speech-input, conversation-bar)
- `examples/nextjs/{app/providers.tsx, lib/env.server.ts, .env.example, package.json}`
- `examples/flights/{src/root.tsx, vite.config.ts, package.json}`
- `docs/more/shadcn-chat-blocks.mdx`, `docs/examples/nextjs.mdx`, `docs/examples/skyline.mdx`

Upstream: every ported file comes from `elevenlabs/ui` at commit `e104e48c52abe19479b613ee1e6009daa8384847`, path
`apps/www/registry/elevenlabs-ui/ui/<name>.tsx`, mapping `live-waveform` → agent-live-waveform, `waveform` →
agent-waveform, `bar-visualizer` → agent-bar-visualizer, `voice-button` → agent-voice-button, `mic-selector` →
agent-mic-selector, `speech-input` → agent-speech-input, `conversation-bar` → agent-conversation-bar. Each file carries
the full MIT notice ("Copyright (c) 2025 Eleven Labs Inc.") plus the upstream path and commit.

## 3. Public surface (registry blocks; imports are `@/components/web-agents/<block>`)

- `agent-live-waveform`: `AgentLiveWaveform(props: AgentLiveWaveformProps)`. Props: `active`, `processing`,
  `level?: () => number`, `mode: "static" | "scrolling"`, `barWidth` 3, `barGap` 1, `barRadius` 1.5, `barHeight` 4,
  `barColor`, `fadeEdges` true, `fadeWidth` 24, `height` 64, `sensitivity` 1, `historySize` 60, `updateRate` 30, plus
  div attributes. Also exports `staticBars(level, count, time)` and `processingBars(count, time)`. It has
  `aria-hidden` and `data-state` = active, processing or idle.
- `agent-waveform`: `Waveform`, `StaticWaveform({ bars = 40, seed = 42 })`, `AudioScrubber` (`aria-label` required,
  `currentTime`, `duration`, `onSeek`, `valueText`, `showHandle`, `step` 5; `role="slider"`), `seededLevels(bars, seed)`,
  `scrubKey(key, time, duration, step, rtl)`.
- `agent-bar-visualizer` (after B3, it also exports `levelDriven(state)`, true only for listening, and
  `speakingWave(index, count, min, max)`): `AgentBarVisualizer({ state: VoiceModeState | "initializing", level, barCount 15, minHeight 20,
  maxHeight 100, centerAlign })`. Also exports `barSequence(state, columns)`, `barHeight(...)` and the type `AgentBarState`.
- `agent-voice-button` (after B2):
  - `VoiceButtonState` gains `"preparing"`. `voiceButtonState` maps preparing → `"preparing"` and stopping →
    `"processing"`.
  - `voiceButtonPressable(state)` is false only for `"processing"`, which is `aria-disabled`; native `disabled` only
    when the caller passes it.
  - `AgentVoiceButton({ state, onPress, label, trailing, icon, level, size, variant,
  waveformClassName, feedbackDuration 1500, ...Button props })` (`aria-pressed` while recording), plus
  `voiceButtonState(dictation)` and the type `VoiceButtonState`.
- `agent-mic-selector`: `AgentMicSelector({ value = "", onValueChange, muted, onMutedChange, level, disabled, className,
  t })`. Also exports `useAudioInputs()` (returns `{ inputs, error, refresh }`), `audioInputs(devices)` and the type
  `AudioInput`.
- `agent-speech-input`: `AgentSpeechInput({ dictation: DictationControls, language?, name?, t?, size?, className?,
  classNames? })`, `AgentVoiceDownload({ prepare: VoicePrepare, title, privacy, t?, className? })` and
  `dictationStateKey(state)`, `pressMic(state, toggle)` (B1). The download card shows `download.starting` with
  `download.firstStart` / `download.alreadyHere` once progress reaches 1 (B4). Parts: `mic`, `micButton`, `micLevel`, `micStatus`, `announcer`, `downloadCard`.
- `agent-conversation-bar`: `AgentConversationBar({ voice: VoiceModeControls, onToggle?, t?, className?,
  waveformClassName?, classNames? })`, `exclusiveVoiceToggle(voice, dictation?, stopOthers?)` and
  `dictationAllowed(voice)`. Parts: `voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus`,
  `announcer`, `downloadCard`.
- `AgentChatBlockProps`: adds `transcriber?: Transcriber`, `voice?: VoiceEngine` and `voiceLanguage?: string` (default
  `locale`). When the panel closes, both hooks end (`open`). Sending discards a dictation under way.
- New strings are needed in the catalog; see section 7.
- Next.js uses `webmcp-agents/voice/index.ts`, which exports `transcriber` (`createCloudTranscriber`, `/api/transcribe`)
  and `voice` (`createRealtimeVoice` on `openai.experimental_realtime("gpt-realtime")`, `/api/realtime`). The env lines
  are `WEB_AGENTS_TRANSCRIPTION_MODEL`, `WEB_AGENTS_SPEECH_MODEL`, `WEB_AGENTS_REALTIME_MODEL`,
  `WEB_AGENTS_REALTIME_VOICE`, `REALTIME_RATE_LIMIT_GLOBAL_DAILY` and `WEB_AGENTS_REALTIME_MAX_MINUTES`, all commented.
  The taint list gains `ELEVENLABS_API_KEY` and `DEEPGRAM_API_KEY`.
- Flights uses `src/webmcp-agents/voice.ts`, which exports `transcriber` (`createBrowserTranscriber()`) and `speaker`
  (`createLocalSpeaker()`). They are passed to `<AgentChat>`.

## 4. Choices and deviations

- No block opens a microphone or plays audio itself. Upstream's `getUserMedia` calls (the mic-selector's permission
  probe, the live-waveform's analyser, conversation-bar's pre-start stream, the waveform's microphone variants) became a
  polled `level()` from the chat's hooks. As a result:
  - the mic selector shows "Microphone 1, 2…" until the page has had access once;
  - `MicrophoneWaveform`, `LiveMicrophoneWaveform`, `RecordingWaveform` and `ScrollingWaveform` are not ported.
- The conversation bar has no keyboard drawer: typing goes through the chat block's composer.
- The speech input's preview shows the state in words, not the transcript, because `useDictation` writes the words
  straight into the message box.
- Blocks use `cn` from the `cn` package (CLAUDE.md), unlike the older blocks' local join. `registry.json` lists `cn` as
  a dependency, and `examples/nextjs/package.json` gains `cn`.
- Blocks stay readable without the chat's design tokens: they use shadcn classes, and motion uses
  `motion-reduce:` variants plus `prefersReducedMotion()` before any frame loop.
- The read-aloud `speaker` is not a prop of the chat block; the brief asked for dictation and voice mode there.
  Flights uses `<AgentChat>`, which has read-aloud.
- The Next.js e2e stubs `/api/realtime` and `/api/transcribe` with `page.route`. One test lets the session POST return
  503 and expects "Voice mode stopped…"; the other holds the POST so voice mode stays connecting, then checks that
  dictation is hidden. No real provider is used.
- The flights e2e installs a fake `SpeechRecognition` (CI Chromium has no on-device recognition) and answers
  `/api/chat` with the kit's `mockChatServer` inside the Playwright process.
- B3: there is no output level anywhere in the contract (`VoiceModeControls.level()` and the session's `level()` are
  the input, 0 unless listening). So speaking is a wave from the Web Animations API: one infinite alternate
  `transform` animation per bar, cancelled on cleanup, with no level and no frame loop, and still bars under reduced
  motion. I used it instead of CSS `@keyframes` because a registry block cannot ship keyframes without a global
  stylesheet entry. The request for real speaking bars is in section 7.
- The registry has no browser project. Block tests are Node tests: server-rendered markup per state, plus the exported
  functions the blocks call. The mocks supply statuses and model lists.

## 5. Unverified or fragile

- Typecheck results:
  - `pnpm registry:typecheck`: clean (exit 0) after the review fixes; group 4's keys have landed. Earlier text, kept:
    clean except the 7 errors for the missing catalog keys in section 7, which go away once
    they land.
  - Flights: one error, in `packages/chat/src/session/chat-tools.ts:185` (`process`, not mine).
  - Next.js: errors only from things not yet in place:
    - `@webmcp-agents/voice` is not installed;
    - `AgentChatBlock` has no voice props until the 12.3 copy;
    - the dist is stale (`skillsFrom`, `createVercel{Transcription,Speech,Realtime}Route` exist in source); a build fixes it.
- `registry/vitest.config.ts`: the `cn` alias points at `dist/index.js` and is untested. `voice-blocks.test.ts` imports
  `@webmcp-agents/testing/chat` from source, which pulls in `render-chat.ts` and its `react-dom/client`.
- `voice-blocks.test.ts` expects "Discard dictation" (a pending key), "Moonshine doesn't support Arabic." (Intl
  DisplayNames in Node) and the chat's exact English strings.
- Next.js e2e:
  - it assumes the session POST goes to `/api/realtime?…` (the AI SDK's `api.token`);
  - the "Voice mode stopped" wording depends on how the engine maps a 503 (`voice_not_configured` or `voice_failed`;
    either matches the regex);
  - the fake device must let the microphone open.
- Flights e2e: it assumes the dictation draft replaces the partial "Flights to" with the final "Flights to Dubai", that
  `<AgentChat>`'s launcher is named after "Assistant", and that read-aloud's offer text matches `voice.read.offer`.
- Flights loads `@webmcp-agents/voice/local` (Supertonic worker); `optimizeDeps.exclude` now lists `@webmcp-agents/voice`.

## 6. Dependencies (not installed)

- `examples/nextjs/package.json`: `"@ai-sdk/openai": "^4.0.110"`, `"@webmcp-agents/voice": "workspace:*"`, `"cn": "^0.5.2"`
- `examples/flights/package.json`: `"@webmcp-agents/voice": "workspace:*"`

## 7. Pending edits in others' files

0. Contract request (B3), not made: an output level for voice mode so the bars can follow the agent's voice. That
   means `outputLevel(): number` (0–1, 0 unless speaking) on `VoiceSession` and on `VoiceModeControls`, fed by the
   speaker's playback (an `AnalyserNode` on the output). Once it exists, the bar visualizer can take an `outputLevel`
   prop and `levelDriven` can add "speaking". B1–B4 need no line in `agent-chat.tsx`.

1. Catalog keys. The blocks use them now; the registry typecheck fails until they exist.
   - `packages/chat/src/customize/types.ts`, the `ChatMessages.voice` interface:
     - add `device: { label: string; menu: string; default: string; unnamed: string }`, with TSDoc: "the microphone
       picker of the registry's mic-selector block: the trigger's name (`{device}`), the menu's heading, the system
       default entry, and an input the browser has not named yet (`{number}`)";
     - add `discard: string` to `voice.mic`, with TSDoc: "the button that drops the words dictated so far (Escape does the same)".
   - `customize/en.ts`:
     - in `voice.mic`, add `discard: "Discard dictation"`;
     - in `voice`, add `device: { label: "Microphone: {device}", menu: "Microphones", default: "Default microphone", unnamed: "Microphone {number}" }`.
   - `locales/ar.ts`:
     - `voice.mic.discard`: "تجاهل الإملاء";
     - `voice.device`: `{ label: "الميكروفون: {device}", menu: "الميكروفونات", default: "الميكروفون الافتراضي", unnamed: "ميكروفون {number}" }`.
   - `locales/es.ts`:
     - `voice.mic.discard`: "Descartar el dictado";
     - `voice.device`: `{ label: "Micrófono: {device}", menu: "Micrófonos", default: "Micrófono predeterminado", unnamed: "Micrófono {number}" }`.
   - If the no-hardcoded-strings or catalog-completeness tests enumerate keys, they pick these up from `en`.
2. 12.3 copy, run by the orchestrator:
   ```
   cp registry/default/*/agent-*.tsx examples/nextjs/components/web-agents/
   ```
   It copies the 7 new blocks, the changed `agent-chat.tsx` and `agent-ui.tsx` (group 3's, if not yet copied).
3. `knip.json`, if it complains: `examples/nextjs`'s `cn` is used only by the copied blocks, which exist after 12.3.

## Knip fixes (after the final check)

- The Next.js example installs only what it shows, as `shadcn add` would.
  - `examples/nextjs/components/web-agents/` keeps agent-chat and its dependencies, which now include
    `agent-mic-selector`.
  - The copies of `agent-bar-visualizer`, `agent-voice-button` and `agent-waveform` are deleted.
- `registry/test/registry.test.ts` now:
  - compares every copy that exists against the registry source;
  - requires `agent-chat.tsx` and each of its local `registryDependencies`.
  - It no longer requires a copy of every registry item.
- The chat block has a mic selector beside the dictation button.
  - The `deviceId` it picks goes to both `useDictation` and `useVoiceMode`, and applies to the next start.
  - It is shown while dictation is possible and disabled while dictation runs.
  - `registry.json`'s agent-chat lists `./agent-mic-selector.json`.
  - `docs/examples/nextjs.mdx` and `docs/more/shadcn-chat-blocks.mdx` say so.
- `knip.json`:
  - `cn` joins the root `ignoreDependencies` beside `lucide-react` and `streamdown` (block dependencies live in
    `registry.json`);
  - `ai` and `@types/react` are removed, as Knip's hints said;
  - `src/ui/index.ts` is removed from `packages/chat`'s entries (redundant).
- Root `package.json` devDependencies gain `"@types/react-dom": "^19.3.0"` for the registry tests.
  - pnpm 11 installed on the next `pnpm knip`, by itself, so `pnpm-lock.yaml` is updated (+246 lines).
  - That update includes the other workspaces' pending dependencies, e.g. `@webmcp-agents/voice` in the examples.
- Results: `pnpm knip` exits 0 (one `.astro` hint, not ours), `pnpm registry:typecheck` exits 0, and
  `pnpm --filter @webmcp-agents/example-nextjs typecheck` exits 0. No tests were run.

## E2E and registry-test fixes (gate 1)

- Flights crashed on load: Playwright's default `chrome-headless-shell` 158 crashes the renderer on
  `SpeechRecognition.available({ langs, processLocally: true })`, which the browser transcriber calls when the chat
  mounts to probe status. Full Chromium and Chrome 158 answer `"downloadable"`, so it is not a product defect.
  `examples/flights/playwright.config.ts` runs both projects with `channel: "chromium"`.
  - Follow-up worth considering: the transcriber could probe lazily (on the first press), so a browser with this crash
    loses only dictation, not the page.
- Flights `e2e/voice.spec.ts` had two bugs.
  - The launcher is "Open assistant", which the `/Assistant/` regex missed (it is case-sensitive).
  - `mockChatServer` needs the page's agent id registered, and it goes under `handler: { agents }`. The spec registers
    a stand-in `concierge`, because the real agent's tools import JSON that Node won't load without import attributes.
- Next.js `voice.spec.ts:68`: Next's dev "N" indicator sits bottom-left, on the composer's Dictate button, and
  intercepted the click. `examples/nextjs/next.config.ts` sets `devIndicators: false`.
- Registry tests:
  - `registry/vitest.config.ts` aliases `lucide-react` (examples/ui's copy) and `streamdown` (examples/nextjs's), as
    it already did for `cn` and `react`.
  - The no-microphone source check in `voice-blocks.test.ts` now strips comments first. The port notes name what
    upstream used (`getUserMedia`, `framer-motion`), to say it is gone.
- No registry block changed in this pass.
- Results: flights e2e 32 passed, Next.js e2e 14 passed, `pnpm registry:test` 72 passed (twice).
