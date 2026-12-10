# Group 9: Voice mode, the cascade (turn 1)

## 1. Tasks

- 9.1 partly. The hook (`useVoiceMode`), `VoiceControl`, `VoiceModeDownload` and every behaviour they own are written:
  the four states, mute, level, Escape/close/unmount ending the session, and one consent card for every model.
  Still to come in turn 2 (shared files): the `voice` prop on `AgentChat` and placing the control, plus strings,
  parts, icons, tokens, `ChatComponents.VoiceControl` and exports. `voice-mode.browser.test.tsx` (R-VOICE-1, 2, 12)
  is turn 2 too, because it renders `<AgentChat voice>`.
- 9.2 done. Session bridge in `packages/chat/src/session/voice-bridge.ts` plus `AgentSession.openVoice`. Test:
  `packages/chat/test/voice-bridge.browser.test.tsx`, 13 cases.
- 9.3 done. `createCascadeVoice` in `packages/voice/src/cascade/`. Tests: `packages/voice/test/cascade.test.ts`
  (node, a hand-made context) and `cascade.chat.browser.test.ts` (through the chat).
- 9.4 done. Barge-in comes in two ways: a partial transcript (immediate) or the detector (`bargeInMs`). Run-side
  interrupt: `runAgent({ interrupt })`. Tested in both cascade files and the bridge test.
- 9.5 done. Test: `cascade.chat.browser.test.ts`, the "yes, confirm" case: `executed` stays 0 until
  `user.confirmInChat`, and the needs-click line is spoken once. Also covered in the node test.
- 9.6 done. `packages/voice/test/cascade-network.chat.browser.test.ts` spies on fetch, XHR, WebSocket and sendBeacon
  for a whole spoken turn with a tool call.
- 9.7 partly. Written: `docs/more/voice-mode.mdx` (the cascade first, the headphones note, and empty "Hosted
  realtime" and "ElevenLabs Agents" sections holding `{/* group 10 */}` and `{/* group 11 */}`) and
  `docs/reference/voice/create-cascade-voice.md`. Still pending: the `agent-chat.md` rows, `OPTION_TYPES`, and
  `meta.ts` (see 7). Snippets are inline code blocks, not `docs/_examples/` files, because docs-examples has no
  `@webmcp-agents/voice` dependency. Moving them needs the dependency in 7.
- 9.8 partly. The playground wiring is written. Its e2e spec (`examples/playground/e2e/voice-mode.spec.ts`, not run)
  covers the press, a single consent card listing both downloads, nothing fetched or recorded before agreeing, and
  Escape. It does not complete a spoken turn: Chromium's fake device plays a tone, and an on-device model would have
  to be downloaded in e2e. The orchestrator decides how (see 5).
- 9.9 deferred, as the brief says.

## 2. Files

New:
- `packages/chat/src/session/voice-bridge.ts`
- `packages/chat/src/voice/voice-mode/{use-voice-mode.ts,index.ts}`
- `packages/chat/src/components/VoiceControl.tsx`
- `packages/chat/test/voice-bridge.browser.test.tsx`
- `packages/voice/src/cascade/{cascade.ts,resource.ts}`; `index.ts` rewritten from the stub
- `packages/voice/test/{cascade.test.ts,cascade.chat.browser.test.ts,cascade-network.chat.browser.test.ts}`
- `docs/more/voice-mode.mdx`
- `docs/reference/voice/create-cascade-voice.md`
- `examples/playground/{playwright.config.ts,e2e/voice-mode.spec.ts}`

Changed:
- `packages/chat/src/session/{run-agent.ts,reducer.ts,use-agent-session.ts}`
- `examples/playground/{src/app.tsx,vite.config.ts,package.json,tsconfig.node.json}`

## 3. Public surface

### How the chat builds a VoiceContext

`useAgentSession(...)` returns `openVoice(options: OpenVoiceOptions): VoiceBridge`
(file `packages/chat/src/session/use-agent-session.ts`; types in `session/voice-bridge.ts`).

- `OpenVoiceOptions = { language: string; translate: Translate; deviceId?: string }`
- `VoiceBridge = { context: VoiceContext; close(): void }`

The hook `useVoiceMode(options: UseVoiceModeOptions): VoiceModeControls` (`packages/chat/src/voice/voice-mode/use-voice-mode.ts`)
calls `openVoice` in the press and then `engine.start(bridge.context)`. It closes the bridge when the session ends.

`UseVoiceModeOptions` fields:
- `engine: VoiceEngine | undefined`
- `session: Pick<AgentSession, "openVoice">`
- `language: string`
- `translate: Translate`
- `open?: boolean` (false ends the session)
- `deviceId?: string`

`VoiceModeControls` fields:
- `available`
- `state: "idle" | "connecting" | "listening" | "thinking" | "speaking"`
- `muted`
- `level()`
- `toggle()`
- `mute(muted?)`
- `end(reason?: "user" | "closed")`
- `lastEnd: VoiceEnd | null`
- `error: ChatErrorCode | null`
- `status: AdapterStatus | undefined`
- `download: VoicePrepare` (group 7's)
- `downloads: readonly ModelChoice[]` (from `engine.downloads?.()`)
- `announcement: { kind; id } | null`

Escape (capture), `open` turning false, unmount and an engine change each end the session.

### What each VoiceContext member does at the edges

- `tools` is a getter. It returns the page's tools plus the chat's own, filtered by the agent's `tools` selection.
  `onToolsChange` fires on any change in name, description or schema, after the tools settle.
- `callTool` for an unknown name, or one outside the selection, never reaches the page. The reply shows a card with
  error `notOnPage`, and the call answers `Error [unavailable]: …` with `isError`. It never rejects.
- After `close()`, `callTool` answers `Error [cancelled]: The voice session ended before this call.`
- A hosted call during a typed run runs at once, in its own one-call `runAgent`. It shares every rule (confirm gate,
  redaction, the card) and its card goes in the open voice reply. A cascade `send` during a typed run cuts that run
  at its next step boundary and starts once it ends. Only the latest queued turn runs: an older queued one ends with
  `done: { reason: "aborted" }`.
- `transcript.user(text, { final })` replaces the open non-final user message, or opens a new one. A late user
  transcript, arriving after its reply opened, is placed before that reply.
- `transcript.agent(delta)` opens the reply if needed, then appends.
- `transcript.endReply({ interrupted?, error? })` marks the reply `interrupted` and/or shows the error with its code.
  The status becomes `error`, but no open card is cancelled.
- `send(text)` returns `{ text, done, interrupt() }`.
  - Blank text: `done` is `{ reason: "stop" }` and nothing runs.
  - `interrupt()` ends `text` at once and aborts the adapter. Page tools run on the main signal, so a running tool
    finishes. `done` is `{ reason: "interrupted" }`, and the message is stored with `interrupted: true`. The next
    request prefixes the user message with `INTERRUPTED_NOTE` (exported from `session/run-agent.ts`).
  - After `close()`: `done` is `{ reason: "aborted" }`.
  - On error: `{ reason: "error", code, error }`.
- `close()` interrupts open turns, drops listeners and keeps every message, so typing continues the conversation.
- Tool events are computed from the message state:
  - `start` when a part appears;
  - `park` with `confirmable: part.confirm === true` for `awaiting-confirmation`;
  - `park` with `confirmable: false` for `awaiting-answer`;
  - `done` with output for done, error or cancelled.
  Parts that already existed when the bridge opened report nothing.

`runAgent` additions:
- option `interrupt?: AbortSignal`;
- result `interrupted?: true`;
- exports `INTERRUPTED_NOTE` and `MaybeInterrupted`.

Reducer actions: `voiceUser { id, text, page?, before? }`, `interrupted { id }`, `voiceError { error }`.

### `createCascadeVoice`

`createCascadeVoice(options: CascadeVoiceOptions): CascadeVoice`, from `@webmcp-agents/voice` (main entry).

`CascadeVoiceOptions` (defaults in brackets):
- `transcriber: Transcriber` (required)
- `speaker: Speaker` (required)
- `vad?: VadModel | (() => VadModel | Promise<VadModel>)` [createEnergyVad()]
- `bargeIn?: boolean` [true]
- `bargeInMs?: number` [250]
- `idleMs?: number` [60000]
- `maxDurationMs?: number` [600000]
- `id?: string` ["cascade"]
- `label?: string`

A missing piece throws `TypeError`.

`CascadeVoice` is a `VoiceEngine` plus `transcriber`, `speaker` and `downloads(): readonly ModelChoice[]`.
`CASCADE_DEFAULTS = { bargeInMs: 250, idleMs: 60000, maxDurationMs: 600000 }`.

End codes:
- `voice_unavailable`: a piece is missing, or still needs its download;
- the microphone's own code;
- `microphone_failed`: the transcriber stopped;
- `speech_failed`, or the speaker's own code;
- `voice_failed`: anything else.

### `VoiceControl` props

All of these are props of `VoiceControlProps`, and of `ChatComponents.VoiceControl` together with `PartProps`:

- `state: VoiceModeState`
- `muted: boolean`
- `toggle(): void`
- `toggleMute(): void`
- `level(): number`
- `label: string`
- `stateLabel: string`
- `muteLabel: string`
- `unavailable: boolean`
- `message: string | null`
- `announcement: string`

Also exported: `voiceControlProps(voice, t)`, `VoiceControl({ voice })` and `VoiceModeDownload({ voice })`.

### To add in turn 2

Strings (keys used, with en wording):

| Key | English |
|---|---|
| `voice.mode.start` | Start voice mode |
| `voice.mode.end` | End voice mode |
| `voice.mode.mute` | Mute microphone |
| `voice.mode.unmute` | Unmute microphone |
| `voice.mode.state.connecting` | Connecting… |
| `voice.mode.state.listening` | Listening |
| `voice.mode.state.thinking` | Thinking… |
| `voice.mode.state.speaking` | Speaking |
| `voice.mode.state.muted` | Muted |
| `voice.mode.ended.user` | Voice mode ended. |
| `voice.mode.ended.idle` | Voice mode ended after a minute of silence. |
| `voice.mode.ended.max-duration` | Voice mode ended: it reached its time limit. |
| `voice.mode.ended.disconnected` | Voice mode ended: the connection dropped. |
| `voice.mode.ended.error` | Voice mode stopped: {reason} |
| `voice.mode.needsClick` | {tool} is waiting for you. Click Confirm on the page or in the chat; I can't confirm it by voice. |
| `voice.mode.download.offer` | Voice mode needs to download {models} once. |
| `voice.mode.download.item` | {model} ({size}) |
| `voice.mode.download.privacy` | Your voice and words stay on this device. |
| `voice.mode.download.fallbackModels` | its speech models |

`ar` and `es` are needed too. `needsClick` also takes `{prompt}`; it can be ignored.

Parts: `voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus` (it also uses `announcer`).

Icons: `voice` and `micOff` (`mic` exists).

Tokens and classes:
- `.wa-chat__voice`, `__voice-button`, `__voice-level`, `__voice-state`, `__voice-mute`, `__voice-status`;
- `[data-state]` and `[data-muted]` on `.wa-chat__voice`;
- the level is set by `useLevelMeter` (group 7's custom property);
- suggested tokens `--wa-voice-active` (the pressed button) and `--wa-voice-speaking`.

Error codes: no new ones. The engine uses `voice_unavailable`, `voice_failed`, `speech_failed`, the `microphone_*`
codes and `voice_not_configured`. All are in `CHAT_ERROR_CODES` already.

## 4. Choices and deviations

- "Cut short" is a field on the stored message, `interrupted: true`, plus the note in `withInterruptions`. The wire
  type is unchanged. `types.ts` should declare the field (see 7).
- Hosted tool calls reuse `runAgent` through a one-call adapter rather than a second resolution path.
- While a confirm gate waits, a voice turn queues and cuts the run's adapter. The gate itself keeps waiting on the
  main signal, so only a click resolves it. The queued turn runs after that.
- The needs-click line is the engine's (`voice.mode.needsClick` through `context.translate`, English if the key is
  missing). It is said once per call id, inside the current reply or as an aside.
- Consent: the engine's combined `status` (`needs-download`, summed bytes) drives group 7's `VoicePrepare`. Its
  `downloads()` names both models on one card. Starting after a download needs one more press, because the
  microphone and audio must be asked for in a gesture.

## 5. Unverified or fragile

- Nothing has been run. Timing-sensitive areas: VAD barge-in in `cascade.test.ts` (real 32 ms frames), and the
  `idle`/`max-duration` tests.
- `cascade.chat.browser.test.ts` assumes AgentChat renders part `voiceButton` with `aria-pressed` and `message`
  bubbles carrying `data-role`. It asserts with `toContain` because bubbles may hold more text.
- The "yes, confirm" test expects the spoken yes to appear as a user bubble while the gate waits. If turn 2 queues
  voice turns without rendering them until they start, change that wait to `transcriber.listens[0].chunks`.
- The 9.8 e2e cannot finish a spoken turn without a model in CI. Options: let the e2e allow a model download, add a
  dev-only test seam in the playground (`?voice=mock`), or accept the pre-consent checks.

## 6. Dependencies (not installed)

- `packages/voice` devDependency: `@webmcp-agents/core: workspace:*`, for the 9.5 test (`defineWebTool`,
  `registerWebTool`, `CONFIRM_ATTR`). This is the voice typecheck's only error.
- `examples/playground` dependencies: `@webmcp-agents/voice: workspace:*`, `onnxruntime-web: ^1.31.1`.
  devDependencies: `@playwright/test: ^1.65.0`, `@webmcp-agents/testing: workspace:*`. Then `pnpm install`.

## 7. Pending edits in others' files

1. `packages/chat/src/types.ts`, `AgentMessage`: add `/** The reply was cut short by the person talking over it (voice mode); the next request says so. */ interrupted?: true;`
2. `packages/chat/src/components/AgentChat.tsx`:
   - add the prop `voice?: VoiceEngine` (TSDoc: voice mode; the button appears only with an engine);
   - call `const voiceMode = useVoiceMode({ engine: voice, session, language: voiceLanguage ?? locale, translate: t, open })`;
   - render `<VoiceControl voice={voiceMode} />` in the composer, next to the mic button, when `voice` is set;
   - render `<VoiceModeDownload voice={voiceMode} />` above the composer.
3. `packages/chat/src/customize/types.ts`: `ChatComponents.VoiceControl?: ComponentType<VoiceControlProps & PartProps>`,
   plus the `voice.mode.*` keys above in the message catalog type.
4. CHAT_PARTS: `voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus`.
5. `packages/chat/src/components/icons.tsx`: `voice` (a waveform) and `micOff`.
6. `packages/chat/src/locales/{en,ar,es}.ts`: the strings in 3.
7. `packages/chat/src/chat.css`: the classes and tokens in 3. Then regenerate the partials.
8. `packages/chat/src/index.ts`: export `useVoiceMode`, `VoiceControl`, `VoiceModeDownload`, `voiceControlProps`,
   and the types `UseVoiceModeOptions`, `VoiceModeControls`, `VoiceModeState`, `VoiceModeAnnouncement`,
   `VoiceControlProps`, `OpenVoiceOptions`, `VoiceBridge`.
9. `packages/voice/vitest.config.ts`:
   - add `webAgentsProject("browser", { name: "voice:chat", include: ["test/**/*.chat.browser.test.{ts,tsx}"] })`
     (the full setup, with the polyfill and the guard);
   - add `exclude: ["test/**/*.chat.browser.test.{ts,tsx}"]` to `voice:browser`.
10. `MessageList.tsx` (optional): show `message.interrupted` as a small "cut short" mark
    (key `voice.mode.cutShort`: "Cut short").
11. Docs:
    - `docs/reference/chat/use-agent-session.md`: `openVoice(options)` and its return.
    - `docs/reference/chat/agent-chat.md`: a `voice` row (`VoiceEngine`, none) and `components.VoiceControl` in
      `chat-components.md`.
    - `chat-parts.md`: the parts in 4. `chat-messages.md`: the keys.
    - `docs/more/meta.ts`: `"voice-mode"` after `"read-aloud"` (or `"voice-input"`).
    - The voice reference README: a `createCascadeVoice` row.
    - `check-docs.mjs` `OPTION_TYPES`: `CascadeVoiceOptions` → `create-cascade-voice.md`, `UseVoiceModeOptions` if
      it gets a page.
    - `docs/_examples/package.json`: `@webmcp-agents/voice: workspace:*`, if the snippets move to files.
12. `knip.json`: `examples/playground` entries `playwright.config.ts` and `e2e/**/*.spec.ts`.

# Turn 2

## 1. Tasks (updated)

- 9.1 done. `voice` on `AgentChatProps`; `VoiceControl` sits beside Send (in the composer's `mic` slot, after the
  dictation button); `VoiceModeDownload` sits above the box (the composer's `download` slot). New test:
  `packages/chat/test/voice-mode.browser.test.tsx` covers:
  - no button without an engine, and no session before the press;
  - the states in words, mute, and transcripts as messages;
  - Escape ending voice mode, not the chat;
  - closing the chat (`closed`);
  - the end reason with a restart;
  - no level under reduced motion;
  - the cut-short mark;
  - one consent card for both models;
  - exclusivity with dictation and read-aloud.
- 9.7 done. The rows, `meta.ts`, `OPTION_TYPES`, the README rows, and snippets as files:
  - `docs/_examples/shared/reference/voice/create-cascade-voice.tsx`, used by `voice-mode.mdx` and the reference page;
  - `docs/_examples/testing/voice-mode.browser.test.tsx`, which runs in docs-examples' tests.
- 9.8 is unchanged (partly; see 5 above).

## 2. Files (turn 2)

Changed:
- `packages/chat/src/{types.ts,index.ts,chat.css}`
- `customize/{parts.ts,types.ts,en.ts,tokens.ts}`
- `locales/{ar,es}.ts`
- `components/{AgentChat,MessageList,VoiceControl,icons}.tsx`
- `packages/voice/src/cascade/cascade.ts` (the needs-click line is now a typed `context.translate` call)
- `packages/voice/vitest.config.ts`
- `docs/reference/chat/{agent-chat,chat-components,chat-parts,chat-messages,use-agent-session,README}.md`
- `docs/reference/voice/{README,create-cascade-voice}.md`
- `docs/more/{meta.ts,voice-mode.mdx}` (my lines only)
- `apps/docs/scripts/check-docs.mjs` (one `OPTION_TYPES` line)
- `docs/_examples/package.json`

New:
- `packages/chat/test/voice-mode.browser.test.tsx`
- the two `_examples` files

## 3. Surface added in turn 2

- `AgentChatProps.voice?: VoiceEngine`. `voiceLanguage` now also sets voice mode's language.
- `AgentMessage.interrupted?: true`. The message element gets `data-interrupted`, and the new part `cutShort`
  (`.wa-chat__cut-short`, "Cut short") appears under it.
- Parts: `voice`, `voiceButton`, `voiceLevel`, `voiceState`, `voiceMute`, `voiceStatus`, `cutShort`.
- Icons: `voice`, `micOff`.
- `ChatComponents.VoiceControl: ComponentType<PartProps & VoiceControlProps>`.
- Strings: `voice.mode.*` as in the table above, plus `voice.mode.cutShort`, in en, ar and es.
- Tokens:
  - `color.voiceActive` → `--wa-chat-color-voice-active` (default: accent);
  - `color.voiceSpeaking` → `--wa-chat-color-voice-speaking` (default: voiceActive).
  - The level reuses `--wa-chat-mic-level`.
  - Classes: `.wa-chat__voice`, `__voice-button`, `__voice-level`, `__voice-state`, `__voice-mute`, `__voice-status`,
    `__cut-short`.
- Exports from `@webmcp-agents/chat`:
  - `useVoiceMode`, `VoiceControl`, `VoiceModeDownload`, `voiceControlProps`;
  - types `UseVoiceModeOptions`, `VoiceModeControls`, `VoiceModeState`, `VoiceModeAnnouncement`,
    `VoiceControlProps`, `OpenVoiceOptions`, `VoiceBridge`.

## 4. One microphone, one speaker

This is enforced in `AgentChat.tsx`, step 3 (`voiceControls`):
- Voice mode's `toggle` is wrapped. When it starts, in the same press, it calls `dictation.stop()` (the words so far
  stay in the box) and `readAloud.stop()`.
- While `voiceMode.state !== "idle"`, the chat renders neither the dictation button, its download card, the speaker
  buttons on replies, nor read-aloud's download card. So neither can start until voice mode ends.

Tests: the two cases under "one microphone and one speaker at a time" in `voice-mode.browser.test.tsx`.

Not enforced the other way: a custom `components.MicButton` or `ReadAloud` is also not rendered while voice mode
runs, because the same condition guards them.

## 5. Unverified (turn 2)

- Nothing was run. I also ran `tsc -p vite` in docs-examples once: no errors.
- `generate-partials.mjs` was not run, so the token table is stale (`voiceActive`, `voiceSpeaking`).
- `chat-theme.md`'s token rows are generated; I did not edit them.
- The voice `cascade.chat.browser.test.ts` and `cascade-network` tests still cast `props` to
  `Partial<AgentChatProps>`. That is harmless now that `voice` exists.
- The `ar` and `es` wording is mine; a native read is worth it.

## 6. Dependencies (turn 2, not installed)

- `docs/_examples/package.json`: `@webmcp-agents/voice: workspace:*` (added).
- Still pending in `packages/voice/package.json`, which isn't mine: devDependency `@webmcp-agents/core: workspace:*`.
  The voice typecheck's only error is the missing module in `test/cascade.chat.browser.test.ts`. That file is also
  shared with group 11's turn 2.
- The playground dependencies from turn 1 are unchanged. Both need `pnpm install`.

## 7. Pending edits (turn 2)

- `packages/voice/package.json`: `"@webmcp-agents/core": "workspace:*"` in `devDependencies`.
- `knip.json`: none needed. `examples/*` already lists `e2e/*.ts` as entries, and Knip's Playwright plugin picks up
  `playwright.config.ts` once `@playwright/test` is a dependency, as in ecommerce.
- Run `node apps/docs/scripts/generate-partials.mjs` for the new tokens.

# Review fixes

All eight defects held against the code; each is fixed, none disputed. No tests run, nothing committed. `voice` and
`chat` typecheck clean.

1. Cut after the run ended (R-VOICE-6). `VoiceReply.interrupt()` in the bridge now marks the turn's assistant message
   `interrupted` when its run has already ended (the cascade already calls `interrupt()` on every barge-in during
   playback, `quiet`). A turn cut while running that still ended on its own is marked too. The session keeps a `cut`
   set so a turn started before React renders the mark still sends it. "How much was heard" is not in the contract
   (`VoiceReply` has no position): out of scope, the mark plus `INTERRUPTED_NOTE` is what the model gets.
   Tests: voice-bridge "a cut after the run finished…", cascade.test "cuts a reply the run already finished…".
2. Stop / New conversation / restore. Cascade: `reply.done` with `aborted` aborts `entry.speak` and the splitter
   (`entry.pump`) and stops playback; a reply that ends `aborted`, `error` or `interrupted` never flushes the
   splitter's unfinished words (`sentencesOf` gets a signal aborted before the flush). A run that already ended has
   nothing left for Stop (the Stop button only shows while streaming); New conversation and restore call
   `bridge.reset()` → `VoiceBridge.onReset`, and `useVoiceMode` ends the session (`closed`), which stops playback.
   The contract has no "silence" call short of ending. Tests: cascade.test "stops speaking at once when the run is
   stopped…", voice-bridge "a new conversation tells the voice session", voice-mode "a new conversation ends voice mode".
3. Voice turn waiting forever (R-VOICE-2). `sendTurn` (and typed `send`) decide from `controller.current`, never from
   rendered status. A run that ends without reporting `finish`/`error` (an adapter throwing on its own abort, a loop
   that threw) gets one from the session in `run`'s `finally`. A turn started before the last run's end is rendered
   uses that run's messages (`afterRun`, `currentHistory`). Test: voice-bridge "a voice turn never waits forever…".
4. Finals while speaking. `talksOver(words, final)`: barge-in off → dropped; the agent's own recent sentences
   (normalized, whole-word match, kept while that reply plays, else 4 s) → dropped; a final with a detector needs
   `bargeInMs` of detected speech (now or just ended). Partials still interrupt at once unless they are echo. Test:
   cascade.test "does not take a final phrase heard while it speaks…".
5. Cached models (R-VOICE-12). `resource.ts`: `loadsFromDevice`, `cascadeStatus` (a cached piece adds no bytes; only
   cached pieces left → `needs-download` with no size). The cascade now has `models()`: one entry, `cached` when
   nothing needs a real download, with the size of what does; consent's `onDevice` reads it and loads in the press.
   `downloads()` already left cached pieces out; now the total agrees. Tests: cascade.test "asks nothing for a model
   already on the device…", voice-mode "a model already on the device loads in the press".
6. Queued phrase dropped (R-VOICE-3). A second phrase while one waits joins it (`"a b"`, in order) as one message;
   the first turn's reply ends `aborted` (it never ran on its own). Test: voice-bridge "a second phrase said…".
7. VAD release. A model built by `options.vad()` is disposed in `end` (or at once if built after the end); a model the
   app passed is `reset()`. If `vad()` rejects, frames stop going to the detector queue and it is ended; barge-in
   goes by words. Test: cascade.test "releases the barge-in model it built…".
8. Escape. Handled only when the event's composed path is inside `[data-web-agents-ui]`; there it still stops
   propagation (so the panel's own Escape doesn't close the chat). The page's Escape is untouched. Test: voice-mode
   "Escape on the page is the page's…".

Files: `packages/voice/src/cascade/{cascade,resource}.ts`, `packages/chat/src/session/{voice-bridge,use-agent-session}.ts`
(`run-agent.ts` unchanged: the finish is reported by the session), `packages/chat/src/voice/voice-mode/use-voice-mode.ts`,
tests `packages/voice/test/cascade.test.ts`, `packages/chat/test/{voice-bridge,voice-mode}.browser.test.tsx`, docs
`docs/reference/chat/use-agent-session.md`, `docs/reference/voice/create-cascade-voice.md`. `voice-bridge.ts` had no
group-10 change when I edited it (re-read first); my edits are in `send` and the returned bridge only.

# Fix pass (tests)

All four files pass twice in a row: `packages/voice/test/{cascade.test.ts,cascade.chat.browser.test.ts}` (25),
`packages/chat/test/{voice-bridge,voice-mode}.browser.test.tsx` (30). voice and chat typecheck clean.

Code fixes (the spec was broken):
- `cascade.ts` `refresh`: speaking → thinking → listening flicker at a reply's end. The playback reports "not playing"
  before the cascade marks the reply played; a reply whose run ended and whose sentences are all out is no longer
  "thinking". (cascade.test "goes listening → thinking → speaking → listening")
- `cascade.ts` barge-in: the detector stays `speaking` through 500 ms of trailing silence, so a 64 ms click passed as
  `bargeInMs` of talk. The cascade now counts the milliseconds of frames that scored as speech (a thin wrapper around
  the VAD model) and interrupts once that count reaches `bargeInMs`; the final-phrase check (`talksOver`) uses the same
  count. (cascade.test "treats speech its detector hears…")

Test fixes (the test asserted something the spec does not say, or raced):
- cascade.test "treats speech…": playback 400 → 1000 ms per sentence; 800 ms of reply was used up by the click, the
  600 ms quiet and the first 120 ms of speech. Same assertions.
- cascade.test "falls back to English…": mockSpeaker fills `text` as playback reads it; wait for the text.
- cascade.chat "talking over a reply…": wait for the tool's `output` (it arrives after the tools settle, a moment after
  `finished`) and for "Sure." to be spoken; the next request's user text starts with `INTERRUPTED_NOTE`, which is right
  (R-VOICE-6), so it is matched as note + "never mind".
- cascade.chat "'yes, confirm'…": the spoken yes is queued behind the parked run (a gate is not a step boundary,
  R-VOICE-2), so its bubble appears only after the click. The test now waits until the cascade has actually sent the
  phrase (`recordingSends` wraps `context.send`), then checks the gate still waits and nothing ran: speech never
  confirms, and the check no longer passes on a phrase that was dropped. After the click: the order runs, the queued
  turn runs (note + "yes, confirm"), its bubble shows. Unregistered tool was only the failure's fallout.
- voice-bridge "a voice turn sent while a run streams…" and "a second phrase…": `reply.done` resolves before React
  renders the run's last parts; wait for the render. Not group 5's adapter change: the session still makes one assistant
  message per reply here. The second request's user message leads with `INTERRUPTED_NOTE` (the typed reply was cut),
  which is right; the test now expects it.
- voice-mode "says why a session ended…": the mock ends at once, possibly before "on" renders; wait for the end message.
- voice-mode "cut short": `mockVoice`'s `{ bargeIn: true }` cuts the step before it; the script had it before the
  reply (cutting the person's phrase). Reordered to say → reply → bargeIn.
