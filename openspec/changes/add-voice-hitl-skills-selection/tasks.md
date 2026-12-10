# Tasks

Order: shared groundwork, then the features that need no audio (2 to 5), then voice (6 to 11), then the registry
and examples, then release. `design.md` decides how (D-numbers); `specs/` decides what (R-numbers).

Ordered so that each group leaves `pnpm check` green. Each group lands its own tests and docs; its last task runs
the gate. Stop `pnpm dev` before `pnpm check` (the docs build shares `.blume/`).

## 1. Shared groundwork

- [x] 1.1 `packages/chat/src/types.ts`: add the `quote` part and the `awaiting-answer` tool state (D1), with TSDoc; verify `pnpm --filter @webmcp-agents/chat typecheck` passes
- [x] 1.2 `shared.ts` and `server/validate.ts`: add `LIMITS.quotes` (8) and `LIMITS.quote` (2000), the `quote` part and the new state to the schema, and `structuredContent` (≤ 8 KB) to `toolOutput` (D2); verify new cases in `test/validate.test.ts` cover accept, too many, too long and an oversized `structuredContent`
- [x] 1.3 `session/reducer.ts`, `session/use-agent-session.ts`, `use-agent-chat`: `send(text, { quotes })` and `sendMessage({ text, quotes })` (D19); verify reducer tests show a user message carrying quote parts before its text part
- [x] 1.4 `adapter/wire.ts`: read `tool-output-available` and record a server-answered call as done without handing it to `callTool` (D23); `toUIMessages` writes quote parts in order; verify `test/wire.test.ts` covers a server-answered call and a quoted message
- [x] 1.5 `session/run-agent.ts`: a registry of chat-answered tools beside the delegate branch in `callTool`, and reserved names resolved before page tools (D3, D12); verify a test where a chat-answered tool resolves from outside and its result reaches the next request
- [x] 1.6 Docs: update `docs/reference/chat/chat-request-schema.md`, `session-reducer.md`, `use-agent-session.md`, `use-agent-chat.md` and `docs/security/limits.md` for the new part, state and limits; verify `pnpm --filter @webmcp-agents/docs test` passes
- [x] 1.7 Record in `notes/compat.md` what a v0.6.0 chat does with a stored conversation that holds a `quote` part (restore or fail), for the release notes (design, Migration Plan); verify the note names the observed behaviour
- [x] 1.8 Run `pnpm check` and verify it is green

## 2. Human in the loop (R-HITL-1 to R-HITL-6)

- [x] 2.1 `packages/core/src/confirm.ts`: accept a trusted click on a `data-web-agents-confirm` / `data-web-agents-decline` control inside library UI that names the waiting tool; export the two attribute names; a confirm or decline click does not set `userClickedAt` (D6); verify `confirm.browser.test.ts` covers confirm, decline, a scripted click, a marker outside library UI, a marker for another tool and keyboard activation (R-HITL-1, R-HITL-2, R-HITL-3)
- [x] 2.2 `confirm.ts` and `events.ts`: `park` carries `confirm: true` from the gate only (D7); verify tests show it absent for `waitingForUser` and for a paused declarative form
- [x] 2.3 `confirm.ts`: keep waiting up to `CONFIRM_SHOWN_TIMEOUT_MS` (120 s) while a visible confirm control for the tool exists in library UI; 10 s otherwise (D8); verify with fake timers: shown, not shown, hidden panel, and that input inside library UI never cancels while a page click elsewhere does (R-HITL-4)
- [x] 2.4 `visuals.ts`: after a chat confirm the cursor presses the page control and no click is dispatched; after a decline the cursor leaves (D9); verify a browser test asserts the control's own handler did not run and the tool's `execute` ran once
- [x] 2.5 Run `pnpm --filter @webmcp-agents/core size` and verify the three budgets hold
- [x] 2.6 `packages/chat`: Confirm and Decline on `ToolCallCard` for a confirmable park; `confirmProps` / `declineProps` on `ChatComponents.ToolCard` and `useAgentChat`; strings `tool.confirm`, `tool.decline` and their accessible names in `en`, `ar`, `es`; new parts in `CHAT_PARTS` (D10); verify browser tests: confirm in chat completes and commits the call, decline shows cancelled, a custom `ToolCard` spreading the props works, the wait is announced once (R-HITL-5, R-HITL-6, R-CHAT-8)
- [x] 2.7 `server/system-prompt.ts`: reword the confirmation line (the person confirms on the page or in the chat; a declined call is not retried); verify the prompt snapshot test is updated on purpose
- [x] 2.8 `registry/default/agent-tool`: render the two buttons from the props, rewrite the header comment, copy to `examples/nextjs/components/web-agents`; verify `pnpm registry:test` passes and the copies are identical
- [x] 2.9 `@webmcp-agents/testing`: `user.confirmInChat(tool)` and `user.declineInChat(tool)` with trusted clicks; verify a kit test uses both (R-TEST-9)
- [x] 2.10 Docs: new `docs/more/ask-the-person.mdx` (the confirmation half); rewrite the page-only rule in `docs/build/confirm-before-it-runs.mdx`, `docs/reference/core/confirmation-unavailable-error.md`, `docs/reference/react/use-web-tool.md` and `docs/reference/testing/user.md`; add `docs/reference/core/confirm-attributes.md`; update `docs/concepts/tool-lifecycle.md`; verify the docs check passes and a search of `docs/` finds no sentence saying only the page click confirms
- [x] 2.11 `examples/ecommerce`: e2e spec that confirms checkout from the chat with a real click and declines once; verify `pnpm e2e` passes for the example on desktop and Pixel 7
- [x] 2.12 Run `pnpm check` and verify it is green

## 3. UI catalog (R-UI-1 to R-UI-12)

- [x] 3.1 `packages/chat/src/ui/define.ts`: `defineChatComponent` and catalog creation with id checks (valid tool name, no repeats) (D11); verify unit tests for a repeated id and an invalid id (R-UI-7)
- [x] 3.2 `ui/validate.ts`: the checker for the catalog's schema subset, with a Standard Schema hook for custom components (D14); verify unit tests per type and that a bad input yields an `invalid_input` result (R-UI-5)
- [x] 3.3 Session: route catalog ids through the chat-answered registry, append descriptors before the agent's `tools` filter, the `awaiting-answer` state, and cancel-on-send / cancel-on-stop (D12, D13); verify tests for accept, decline, cancel by sending, cancel by Stop, no timeout, and the agent filter (R-UI-3, R-UI-4, R-UI-8)
- [x] 3.4 The eight built-in components in `ui/components/`, one file each, text-only rendering and the URL rule (D15), keyboard and accessible names; verify a browser test per component, plus markup-as-text, a `javascript:` link dropped, a password field refused, and a required field's error (R-UI-2, R-UI-9, R-UI-10, R-UI-11)
- [x] 3.5 New entry `@webmcp-agents/chat/ui` in `package.json` `exports`, `tsdown.config.ts` and `knip.json`; `ui` on `AgentChatProps`, `useAgentChat`, `useAgentSession`; verify `pnpm turbo run check-exports` passes and a build test shows `dist/index.js` holds no catalog component (R-UI-1)
- [x] 3.6 Restore and reload: an answered component re-renders read-only, a waiting one becomes dismissed, restore removes it (R-UI-6); verify browser tests for the three
- [x] 3.7 Server: catalog tools pass the allowlist like page tools and count toward `LIMITS.tools`; verify a handler test with an allowlist that omits one (R-UI-8)
- [x] 3.8 Strings under `ui.*` in `en`, `ar`, `es`; parts and replaceable components for the catalog; tokens in `chat.css`; run `node apps/docs/scripts/generate-partials.mjs`; verify the sentinel-catalog test covers every catalog string and the partials check passes (R-CHAT-8, R-CHAT-9)
- [x] 3.9 `registry/default/agent-ui`: the catalog on `examples/ui` primitives through the headless hook; copy to the Next.js example; verify `pnpm registry:test` and a block test that answers an `ask_choice` (R-UI-12)
- [x] 3.10 `@webmcp-agents/testing`: `user.answer(component, value)`; verify a kit test (R-TEST-9)
- [x] 3.11 Docs: `docs/more/chat-ui-components.mdx`, the asking half of `docs/more/ask-the-person.mdx`, reference pages `define-chat-component.md`, `chat-ui-catalog.md` and one per built-in component under `docs/reference/chat/`, rows for `ui` in `agent-chat.md`, new option types in `OPTION_TYPES`, snippets in `docs/_examples/`; verify the docs check and `pnpm --filter @webmcp-agents/docs-examples test` pass
- [x] 3.12 `examples/ecommerce`: pass a catalog subset, add an e2e spec where the agent asks a shipping choice; verify `pnpm e2e` passes
- [x] 3.13 Run `pnpm check` and verify it is green

## 4. Text selection (R-SEL-1 to R-SEL-11)

- [x] 4.1 Settle D18: build `examples/nextjs` with a `::highlight(wa-quote)` rule in `chat.css`; keep it there if `next build` passes, else move it to an optional `chat-highlight.css` export; verify the build passes and record the outcome in `notes/selection.md`
- [x] 4.2 `packages/chat/src/selection/`: capture (composed ranges, plain inputs and textareas), the quotable filter with `isSensitiveControl`, library UI and `data-agent-no-quote`, listeners only while enabled and open (D16); verify browser tests: prop off, panel closed, opened with a selection, password field, marked region, chat's own text, a selection across a boundary, whitespace only (R-SEL-1, R-SEL-6, R-RED-7)
- [x] 4.3 The quote button: placement, `popover="manual"` with a fallback, `pointerdown` keeps the selection, the touch rule (D17); verify tests that the selection and focus are untouched until activation, and the touch placement with an emulated touch pointer (R-SEL-2, R-SEL-8)
- [x] 4.4 The shortcut (default Alt+Shift+Q, `shortcut: false`, a custom combo); verify tests for the default, nothing selected, and removed (R-SEL-3)
- [x] 4.5 Composer chips: add, remove, Backspace, the 8 and 2,000 limits with the shortened marker, no duplicates, Send needs text; `QuoteChip` and `QuoteButton` components and parts (D38); strings under `quote.*` in `en`, `ar`, `es`; verify browser tests for each rule and the live-region announcements (R-SEL-4, R-SEL-11, R-CHAT-8)
- [x] 4.6 The highlight: set while chips exist, cleared on remove and send, safe when the passage leaves the DOM; verify a browser test where supported and a no-throw test without `CSS.highlights` (R-SEL-9)
- [x] 4.7 Server: quotes become escaped `<quote page="…">` blocks before the person's text, the prompt sentence appears only when a quote exists, a cross-origin source is dropped (D20); verify handler tests: the model's messages for a quoted turn, an escaped closing marker, 9 quotes refused with 400 (R-SEL-5, R-SEL-7, R-SEL-10)
- [x] 4.8 Message rendering and restore: sent quotes show above the text and survive a reload; verify a browser test (R-SEL-5)
- [x] 4.9 Redaction: quotes follow message-content rules in telemetry and the redactor applies when content is recorded; verify a telemetry test with content off and on (R-RED-8)
- [x] 4.10 `@webmcp-agents/testing`: `user.select(text)` and the `toHaveQuote` matcher (one file, camelCase export, for konsistent); verify kit tests and a failing-matcher message test (R-TEST-9)
- [x] 4.11 `textSelection` on `AgentChatProps` and the registry's `agent-chat` block (copied to the Next.js example); verify `pnpm registry:test`
- [x] 4.12 Docs: `docs/more/text-selection.mdx`, rows in `docs/reference/chat/agent-chat.md`, `chat-components.md`, `chat-parts.md`, `chat-messages.md`, a section in `docs/security/redaction.md`, snippets in `docs/_examples/`; verify the docs check passes
- [x] 4.13 `examples/ecommerce`: turn `textSelection` on, add an e2e spec that quotes a product description; verify `pnpm e2e` passes
- [x] 4.14 Run `pnpm check` and verify it is green

## 5. Agent skills (R-SKILL-1 to R-SKILL-12)

- [x] 5.1 Add `yaml` to `packages/chat` dependencies; verify `pnpm install` succeeds, `pnpm knip` is clean and `scripts/check-build.mjs` still passes (the package is reachable only from the server entry)
- [x] 5.2 `packages/chat/src/server/skills/`: the skill shape, frontmatter parsing, name and description rules, `defineSkill`, `skillsFrom(dir)` (D21); verify unit tests with fixture folders: two skills, a missing description, a bad name, a duplicate (R-SKILL-1)
- [x] 5.3 `agent.ts`: `skills?: readonly string[]` on `WebAgentConfig` and `WebAgent`; the handler checks every name at creation and scopes skills per agent and sub-agent (D21); verify tests for a subset, a sub-agent's own list and an unknown name (R-SKILL-7)
- [x] 5.4 `server/system-prompt.ts`: the skills listing (D25); verify prompt tests: listed names and descriptions, no body text, no section without skills (R-SKILL-2)
- [x] 5.5 `server/web-agent.ts` and `server/handler.ts`: `load_skill` and `read_skill_file` with `execute`, the `stopWhen` rule, path checks, `scripts/` refused, `allowed-tools` ignored (D22); verify handler tests: a load and a reply in one response, an unknown skill, traversal, a script, the step limit, and that tools and confirmations are unchanged by `allowed-tools` (R-SKILL-3, R-SKILL-5, R-SKILL-6)
- [x] 5.6 The stream transform and rehydration: the browser gets a stub, the server supplies the text on later requests, a removed skill reads as unavailable, a `skills` field in the body is dropped (D23); verify tests that read the response bytes for the skill's text (absent), send a tampered history, and send a body with `skills` (R-SKILL-4, R-SKILL-11)
- [x] 5.7 `remoteSkill`: https only, same-origin redirects, timeout, size limit, integrity, the unpinned log, single flight, background revalidation through `waitUntil`, last good copy, retry after a failed first fetch (D24); verify tests against a stubbed `fetch`: fetch count across 100 requests, revalidation headers, each failure in R-SKILL-9 (R-SKILL-8, R-SKILL-9)
- [x] 5.8 `remoteSkills(origin)`: read `/.well-known/agent-skills/index.json`, verify digests, skip archive entries; verify tests for a good index, one bad digest and an archive (R-SKILL-10)
- [x] 5.9 `vite/`: `webAgentsChatDev({ skills })`; verify the vite-plugin test serves a skill load in dev (R-SKILL-12)
- [x] 5.10 Chat: the tool card words a skill load ("Read skill: <name>") from the catalog in `en`, `ar`, `es`; verify a browser test and the sentinel test (R-CHAT-8)
- [x] 5.11 `@webmcp-agents/testing`: `mockChatServer` accepts skills and `mockModel` can script a load; verify a kit test reads both steps from one response (R-TEST-10)
- [x] 5.12 Docs: `docs/more/agent-skills.mdx`, `docs/security/remote-skills.md` (pinning as the default, the origin list, what a skill cannot do, the serverless bundling note), reference pages `skills-from.md`, `define-skill.md`, `remote-skill.md`, `remote-skills.md`, rows in `create-chat-handler.md`, `define-web-agent.md`, `web-agents-chat-dev.md`, `system-prompt.md`; `OPTION_TYPES`; snippets in `docs/_examples/`; verify the docs check passes
- [x] 5.13 `examples/nextjs`: a `skills/` folder with one skill, wired in `app/api/chat` and traced into the build; verify `next build` passes and an e2e spec sees the skill step
- [x] 5.14 Run `pnpm check` and verify it is green

## 6. Voice foundations

- [x] 6.1 Scaffold `packages/voice` with the files konsistent requires (`package.json`, `README.md`, `tsconfig.json`, `tsdown.config.ts`, `vitest.config.ts`, `src/index.ts`), the four entries of D26 with the `@webmcp-agents/source` condition, optional peers, the worker-URL plugin, `knip.json` entries, the fixed changeset group; verify `pnpm konsistent`, `pnpm knip` and `pnpm turbo run check-exports` pass
- [x] 6.2 `packages/chat/src/types.ts`: `Transcriber`, `Speaker`, `VoiceEngine`, `VoiceContext`, `VoiceSession` (D27), exported from the main entry with TSDoc; verify typecheck and a type test that a minimal object satisfies each
- [x] 6.3 `packages/voice/src/audio/`: capture (constraints, 16 kHz worklet, level), playback queue, track release on every exit (D28); verify browser tests with a synthetic `MediaStream`: resampled frames arrive, `stop()` ends the tracks, playback `stop()` drops the queue
- [x] 6.4 `packages/voice/src/vad/`: Silero through an injected pipeline kit, phrase start and end events (D29); verify unit tests with recorded fixtures and no model download
- [x] 6.5 `@webmcp-agents/testing`: `mockTranscriber`, `mockSpeaker`, `mockVoice` (scripted text, status and tool calls), in `chat/` (D40); verify kit tests for dictation text, recorded speech and a status change (R-TEST-8)
- [x] 6.6 `server/models.ts`: optional `transcription`, `speech` and `realtime` loaders on `ProviderSpec`; new `elevenlabs` and `deepgram` specs; loaders on `openai`, `groq`, `google`, `mistral`; the "no model of that kind" and missing key / package messages; optional peers and devDependencies; `ELEVENLABS_API_KEY` and `DEEPGRAM_API_KEY` in `turbo.json` and the `.env.example` files; the Biome override unchanged; verify `test/models.test.ts` cases for each scenario and that the v0.6.0 model tests pass unchanged (R-MODEL-18, R-MODEL-19, R-MODEL-21)
- [x] 6.7 Docs: `docs/reference/voice/README.md` (with `slug`) and `meta.ts`, `docs/reference/chat/voice-types.md`, rows in `resolve-model.md`; verify the docs check passes and konsistent's reference warning for `voice` is gone
- [x] 6.8 Run `pnpm check` and verify it is green

## 7. Speech to text (R-STT-1 to R-STT-10)

- [x] 7.1 Chat: `transcriber` on `AgentChatProps`; `MicButton` (D38; idle, preparing, listening, stopping), the level meter with a reduced-motion path, text at the caret with partial replaced by final, press-again stops, Escape discards, closing stops, dictating while a run streams; the download offer through the existing `DownloadCard`; strings under `voice.*` in `en`, `ar`, `es`; parts and tokens; verify browser tests with `mockTranscriber` for each scenario of R-STT-1, R-STT-2, R-STT-3, R-STT-5 and R-STT-10, plus the sentinel test (R-CHAT-8, R-CHAT-9)
- [x] 7.2 Permission handling: ask on first press only; blocked, no device and insecure-context messages by code; verify browser tests with a stubbed `getUserMedia` for allow, deny and not found, and that page load asks nothing (R-STT-4)
- [x] 7.3 Language: follow the chat's locale, the app's override, and `unavailable` with a reason when the transcriber lacks the language; verify tests for an Arabic page with a multilingual and an English-only transcriber (R-STT-8)
- [x] 7.4 `packages/voice/src/local/transcriber/`: the worker, protocol and engine after `local-agent`'s, the model table of D29, cache detection, WebGPU then WASM, Voxtral through its model classes and only with WebGPU, `models()` / `selectModel`, and `moonshine-tiny-ar` reachable only by name; verify unit tests with an injected kit (no download): default model, statuses, Voxtral without WebGPU, the picker list, and that no default selects the Arabic Moonshine model (R-STT-9)
- [x] 7.5 `createBrowserTranscriber`: `processLocally` only, `available()` and `install()` mapped to statuses, never a cloud recognition (D31); verify browser tests with a stubbed `SpeechRecognition`: available, downloadable, unavailable language (R-STT-6)
- [x] 7.6 `createCloudTranscriber` and `createTranscriptionHandler` (phrases as WAV, limits, guard, not-configured code) (D30); wire the dev route in `webAgentsChatDev` and the guards in `@webmcp-agents/vercel-api`; verify handler tests with a scripted transcription model: text back, too long, too large, no key named in the log only; and a browser test that the first phrase arrives before the second ends (R-STT-7, R-MODEL-19)
- [x] 7.7 A network test: with the on-device and the browser transcriber, a stubbed `fetch` records no request carrying audio or text during dictation (R-STT-6)
- [x] 7.8 Telemetry: the transcription span records duration, model and size and no audio or text; verify a telemetry test (R-RED-8, R-RED-9)
- [x] 7.9 `@webmcp-agents/testing`: `mockSpeechServer` for the transcription route; verify a kit test (R-TEST-10)
- [x] 7.10 Docs: `docs/more/voice-input.mdx` (the three kinds, a model table with sizes, languages and licenses, the Moonshine Arabic terms, the Chrome Arabic gap), reference pages `create-local-transcriber.md`, `create-browser-transcriber.md`, `create-cloud-transcriber.md` under `docs/reference/voice/` and `create-transcription-handler.md` under `docs/reference/chat/`, rows in `agent-chat.md`; `OPTION_TYPES`; snippets; verify the docs check passes
- [ ] 7.11 Manual check on real hardware, recorded in `notes/stt-manual.md`: dictate in English, Arabic and Spanish with Whisper base in Chrome (WebGPU) and Safari (WASM or WebGPU), and once with Voxtral; verify each row records the browser, the model, the time to first text and whether the text was right
- [x] 7.12 Run `pnpm check` and verify it is green

## 8. Text to speech (R-TTS-1 to R-TTS-10)

- [x] 8.1 Spike, before any other task in this group: run `onnx-community/Kokoro-82M-v1.0-ONNX` on the installed transformers.js in a worker and record the phonemizer's license in `notes/kokoro-spike.md`; verify the note says go or no-go. On no-go, run the `openspec-update-change` workflow to map English and Spanish to Supertonic 3 in R-TTS-5 and D32 before continuing
- [x] 8.2 Chat: `speaker` on `AgentChatProps`; `ReadAloud` (D38) on finished assistant messages with text, one at a time, stop on second press, on another message, on send, on close; text parts only; never on its own; the download offer through `DownloadCard`; strings, parts, tokens; verify browser tests with `mockSpeaker` for R-TTS-1, R-TTS-2, R-TTS-3, R-TTS-6, R-TTS-9 and R-TTS-10 (R-CHAT-8)
- [x] 8.3 `packages/voice/src/local/speaker/`: the sentence splitter and the streaming contract (first sentence plays while later ones synthesise, stop abandons synthesis); verify unit tests with an injected synthesiser (R-TTS-4)
- [x] 8.4 Dropped: the spike (8.1) was a no-go (`notes/kokoro-spike.md`), so there is no Kokoro engine and Supertonic 3 (8.5) speaks every on-device language; verify no Kokoro code or dependency is in `packages/voice`
- [x] 8.5 The Supertonic 3 engine on `onnxruntime-web`, ported from `tts-supertonic-demo` (four-model pipeline, Cache API store, chunking, ten voices, WebGPU then WASM); verify unit tests with injected sessions for chunking and voice loading, and no download
- [x] 8.6 `createLocalSpeaker({ model: "auto" })`: language to model, the app's override, `unavailable` for an unsupported language; verify tests for `en`, `es`, `ar`, an unsupported tag and a forced model (R-TTS-5)
- [x] 8.7 `createCloudSpeaker` and `createSpeechHandler` (one sentence per request, the length limit, guard, not-configured code); dev route and Vercel guards; verify handler tests with a scripted speech model: audio back, too long refused before the provider, no key named in the log only (R-TTS-8, R-MODEL-19)
- [x] 8.8 A network test: with the on-device speaker a stubbed `fetch` records no request carrying the message's text (R-TTS-7)
- [x] 8.9 Telemetry: the speech span records characters and model and no text or audio; verify a telemetry test (R-RED-9)
- [x] 8.10 Docs: `docs/more/read-aloud.mdx` (the language rule, sizes, Supertonic 3's OpenRAIL-M terms and archived upstream), reference pages `create-local-speaker.md`, `create-cloud-speaker.md`, `create-speech-handler.md`, rows in `agent-chat.md`; `OPTION_TYPES`; snippets; verify the docs check passes
- [ ] 8.11 Manual check recorded in `notes/tts-manual.md`: read a reply aloud in English and Arabic (both Supertonic 3) in Chrome and Safari; verify each row records the download size shown, the time to first audio and whether stop was immediate
- [x] 8.12 Run `pnpm check` and verify it is green

## 9. Voice mode: the cascade (R-VOICE-1 to R-VOICE-7, R-VOICE-11, R-VOICE-12)

- [x] 9.1 Chat: `voice` on `AgentChatProps`; `VoiceControl` (D38) with the four states, mute, the level, Escape and close ending the session; consent for the microphone and for every model the engine uses in one offer; strings, parts, tokens; verify browser tests with `mockVoice` for R-VOICE-1, R-VOICE-2 and R-VOICE-12 (R-CHAT-8)
- [x] 9.2 The session bridge for engines: write both sides' transcripts as messages, run page tools through the existing `callTool` path, honour the agent's `tools` selection, keep the conversation when a session ends or fails; verify tests with `mockVoice`: transcripts in order, a tool card, continue by typing, a dropped connection, a tool that finishes after the drop (R-VOICE-3, R-VOICE-4, R-VOICE-11)
- [x] 9.3 `createCascadeVoice({ transcriber, speaker })`: phrase end starts a turn through `session.send`, deltas to sentences to the speaker, silence starts nothing (D33); verify tests with the three mocks and `mockAdapter`: the handler receives a normal user message, the first sentence is spoken before the reply ends, silence sends nothing (R-VOICE-7)
- [x] 9.4 Barge-in: speech during playback stops playback, the run ends at the next step boundary, a tool in flight finishes, the unspoken part never plays; verify tests for each (R-VOICE-6)
- [x] 9.5 Confirmation in voice: a `park` makes the engine speak the needs-a-click line once, and no transcript can confirm; verify a test where the scripted person says "yes, confirm" and the tool keeps waiting until `user.confirmInChat` (R-VOICE-5, R-HITL-2)
- [x] 9.6 A network test: the cascade with on-device mocks and a local adapter makes no request during a turn (R-VOICE-7)
- [x] 9.7 Docs: `docs/more/voice-mode.mdx` (the cascade first, the headphones note), reference `create-cascade-voice.md`, rows in `agent-chat.md`; `OPTION_TYPES`; snippets; verify the docs check passes
- [x] 9.8 `examples/playground`: a voice toggle that pairs the cascade with the cloud adapter and on-device speech; verify an e2e spec with Chromium's fake media device completes one spoken turn that calls a tool
- [x] 9.9 Run `pnpm check` and verify it is green

## 10. Voice mode: hosted realtime (R-VOICE-4, R-VOICE-8, R-VOICE-9)

- [x] 10.1 `createRealtimeHandler({ model, agents, tools, voice })`: validate the tools with the chat schema, apply the allowlist, build instructions from the registry, ignore instructions in the body, mint the token, refuse a provider that cannot mint; dev route and Vercel guards; verify handler tests with a scripted realtime factory: the session config's instructions and tools, a body with instructions ignored, no key in the response, masked keys in errors (R-VOICE-8, R-MODEL-20)
- [x] 10.2 `packages/voice/src/realtime/`: the session subclass of `Experimental_AbstractRealtimeSession`, capture and playback through the shared audio module, tool calls through the session bridge, transcripts as messages (D34), on the installed `ai@^7.0.163` with no bump (D4); a test that imports every experimental name used, so an SDK bump that removes one fails here; verify unit tests with a scripted session
- [x] 10.3 The bridge tools `page_tools` and `call_page_tool`, added to every hosted session with the instruction line (D35); verify tests: a tool registered after the session started is callable through the bridge, a tool that is gone answers `unavailable`, the agent's selection applies to both paths (R-VOICE-4)
- [x] 10.4 Session bounds: the idle and maximum limits, capped by the endpoint, with the reason shown (D37); verify fake-timer tests for both (R-VOICE-9)
- [x] 10.5 Docs: the realtime section of `docs/more/voice-mode.mdx` (what the session gets, that skills do not apply, the bridge), reference `create-realtime-voice.md` and `create-realtime-handler.md`, a section in `docs/security/limits.md`; `OPTION_TYPES`; snippets; verify the docs check passes
- [ ] 10.6 Manual check with a real key, recorded in `notes/realtime-manual.md`: one session on OpenAI and one on Google that call a tool, navigate, call a tool through the bridge and reach a confirmation; verify each row records the model, the outcome and the latency felt
- [x] 10.7 Run `pnpm check` and verify it is green

## 11. Voice mode: ElevenLabs Agents (R-VOICE-10)

- [x] 11.1 `setupElevenLabsAgent({ agentId })` and `createElevenLabsHandler({ agentId })` in `packages/chat/src/server` (REST with `ELEVENLABS_API_KEY`, the two bridge tools with a 120 s response timeout, the conversation token) (D36); verify tests against a stubbed `fetch`: the tool definitions sent, idempotent on a second run, the token response holds no API key (R-VOICE-10)
- [x] 11.2 `packages/voice/src/elevenlabs/`: `createElevenLabsVoice({ agentId, endpoint })` on `@elevenlabs/client` loaded by a literal `import()`, WebRTC, handlers for the bridge tools, transcripts as messages, `unavailable` naming the package when it is missing; verify unit tests with a stubbed client: a turn that runs a page tool, both transcripts recorded, the missing-package status (R-VOICE-10)
- [x] 11.3 Docs: `docs/more/voice-mode.mdx` gains the ElevenLabs section, whose first paragraph says the handler's model, instructions and skills do not apply; reference `create-eleven-labs-voice.md`, `create-eleven-labs-handler.md`, `setup-eleven-labs-agent.md` with the setup script; `OPTION_TYPES`; snippets (a type stand-in for the vendor package under `docs/_examples`, mapped in its tsconfig `paths` and in `knip.json`); verify the docs check passes
- [ ] 11.4 Manual check with a real agent, recorded in `notes/elevenlabs-manual.md`: run the setup script, hold one session that calls a tool and reaches a confirmation; verify the note records the outcome and whether the 120 s timeout held
- [x] 11.5 Run `pnpm check` and verify it is green

## 12. Registry voice blocks and examples

- [x] 12.1 Port to `registry/default/` (D39) with ElevenLabs UI's MIT notice kept: `agent-voice-button`, `agent-live-waveform`, `agent-waveform`, `agent-bar-visualizer`, `agent-mic-selector` (`asChild` → `render`); `cn` from the `cn` package, primitives from `@/components/ui/*`, CSS transitions in place of `framer-motion`; add to `registry.json`; verify `pnpm registry:build`, `registry:typecheck` and `registry:test` pass
- [x] 12.2 `agent-speech-input` driven by a `Transcriber` and `agent-conversation-bar` driven by a `VoiceEngine`; wire both into the `agent-chat` block behind its props; verify block tests with the kit's mocks
- [x] 12.3 Copy every new and changed block to `examples/nextjs/components/web-agents`; verify the registry test's identical-copies check passes
- [x] 12.4 `examples/nextjs`: voice input and voice mode in the block chat, the realtime and speech routes under `app/api/`, keys tainted in `lib/env.server.ts`; verify `next build` passes and an e2e spec opens voice mode with the fake media device
- [x] 12.5 `examples/flights`: dictation with the browser transcriber and read-aloud; verify its e2e spec passes
- [x] 12.6 Docs: `docs/more/shadcn-chat-blocks.mdx` lists the new blocks with their install commands and the attribution; the examples pages under `docs/examples/` say what each example now shows; verify the docs check passes
- [x] 12.7 Run `pnpm check` and verify it is green

## 13. Release and integration

- [x] 13.1 `CLAUDE.md`: the project structure (`packages/voice`, `chat/src/ui`, `selection`, `server/skills`), the confirm rule's new wording, and gotchas found on the way; `.agents/plans/00-web-agents-roadmap.md`: the five features; verify both name every new package entry and public API in this change
- [x] 13.2 A minor changeset for the fixed group that lists the five features, the one visible change for existing pages (R-CHAT-10) and the deploy-together note (D5); verify `pnpm changeset status` shows `@webmcp-agents/voice` in the group
- [x] 13.3 A browser test that renders `<AgentChat>` with none of the new props and compares its parts with the v0.6.0 list plus Confirm and Decline on a parked tool; verify it passes (R-CHAT-10)
- [x] 13.4 Bundle check: build `examples/ecommerce` with no voice import and verify no chunk contains transformers.js, onnxruntime-web, a worker of the voice package or a catalog component it did not import
- [x] 13.5 Docs sweep against D41: every page and reference file it lists exists and sits in its folder's `meta.ts`, and every new public API in the proposal's Impact section has a reference page; verify `pnpm --filter @webmcp-agents/docs test` passes and a script over D41's list finds no missing file
- [ ] 13.6 Run `pnpm check`, `pnpm e2e` and `pnpm turbo run check-exports`; verify all three are green
- [ ] 13.7 Drive the playground by hand: a confirm-gated tool confirmed in the chat while scrolling the conversation, a question answered, a quote sent, a skill loaded, one dictated message, one voice turn interrupted mid-reply; verify the cursor still yields to the person and every tool completes

## Workflow follow-up

- Run `pnpm capture` for the new docs pages' stills and clips once the features are in.
- Archive the change after review; sync the eleven delta specs into `openspec/specs/`.
