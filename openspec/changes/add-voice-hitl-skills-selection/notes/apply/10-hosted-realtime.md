# Group 10: Hosted realtime (handoff, turns 1 and 2)

## 1. Tasks

- 10.1 done: `createRealtimeHandler` in `packages/chat/src/server/realtime-handler.ts`, tests with a scripted
  `getToken` factory. Dev route, Vercel guard and the server index export are turn 2 (section 7).
- 10.2 done: bridge tools in `packages/voice/src/bridge/`, tests with a hand-made `VoiceContext`.
- 10.3 done: `createRealtimeVoice` in `packages/voice/src/realtime/`, tests with scripted connections and microphones
  (no network, no AudioContext), plus an SDK-shape test that imports every experimental AI SDK name used.
- 10.4 done: `bounds.ts` (idle + max duration, holds, drain), capped by the endpoint; fake-timer tests.
- 10.5 partly: reference pages written (`docs/reference/chat/create-realtime-handler.md`,
  `docs/reference/voice/create-realtime-voice.md`, `docs/reference/voice/bridge-tools.md`) and the snippet
  `docs/_examples/shared/reference/chat/create-realtime-handler.ts`. The guide section, limits section and
  OPTION_TYPES rows are pending edits in shared files (section 7).
- 10.6 deferred (manual, needs a key). 10.7 deferred (final `pnpm check`).

Not run, per the brief: vitest, Biome, build, knip, konsistent, docs checks. Ran: `pnpm --filter @webmcp-agents/voice
typecheck` clean; `pnpm --filter @webmcp-agents/chat typecheck` clean apart from `src/components/VoiceControl.tsx`
(group 9, mid-edit) at the time of an earlier run, clean at the last run.

## 2. Files

Created:

- `packages/voice/src/bridge/bridge.ts`, `index.ts`.
- `packages/voice/src/realtime/session.ts`, `bounds.ts`, `realtime-voice.ts`, `index.ts`. (`src/entries/realtime.ts`
  already re-exported `../bridge` and `../realtime`; untouched.)
- `packages/voice/test/voice-context.ts` (hand-made VoiceContext), `realtime-fakes.ts`, `bridge.test.ts`,
  `realtime-voice.test.ts`, `realtime-bounds.test.ts`, `realtime-sdk.test.ts`.
- `packages/chat/src/server/realtime-handler.ts`, `packages/chat/test/realtime-handler.test.ts`.
- Docs: the three reference pages and the `_examples` snippet above.

Changed: nothing outside these.

## 3. Contracts

### 3.1 `createRealtimeHandler(options): (req: Request) => Promise<Response>` (`@webmcp-agents/chat/server`)

Options (`RealtimeHandlerOptions`):

| Option | Type | Default | Notes |
|---|---|---|---|
| `model` | `string \| RealtimeModelSource` | `WEB_AGENTS_REALTIME_MODEL` env, else `"openai/gpt-realtime"` (`DEFAULT_REALTIME_MODEL`) | `"<provider>/<model>"`, providers `providersFor("realtime")` = openai, google, xai; or `{ realtime: Experimental_RealtimeFactory, model, provider? }`. Throws at creation: unknown/unsupported id, or a factory without `getToken` (TypeError naming the providers that can). |
| `agents` | `WebAgent[]` | `[]` | Instructions come only from here (R-VOICE-8). |
| `tools` | `ToolAllowlist` | none | Same shape as createChatHandler's; pinned descriptors win. |
| `voice` | `string` | provider default | The provider's voice name; server-only. |
| `system` | `string` | `DEFAULT_SYSTEM_PROMPT` | Base prompt. |
| `requireAgent` | `boolean` | `false` | 400 without an agent. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Key lookup + masking. |
| `guard` | `(req) => Response \| undefined \| Promise<…>` | none | Runs after the cross-site check, before GET/POST. |
| `maxDurationMs` | `number` | `600000` | RangeError if ≤ 0. |
| `idleMs` | `number` | `60000` | RangeError if ≤ 0. |
| `expiresAfterSeconds` | `number` | `60` | Token lifetime (only bounds connecting). |
| `sessionConfig` | `Omit<Partial<SessionConfig>, "instructions" \| "tools" \| "voice">` | none | Server-side extras (turn detection…). |

Exports beside it: `DEFAULT_REALTIME_MODEL`, `REALTIME_LIMITS { maxDurationMs: 600000, idleMs: 60000,
expiresAfterSeconds: 60 }`, `REALTIME_BRIDGE_TOOLS`, `REALTIME_BRIDGE_INSTRUCTIONS` (identical copies of voice's
`BRIDGE_TOOLS` / `BRIDGE_INSTRUCTIONS`: chat cannot import voice), `REALTIME_VOICE_NOTE`, types `RealtimeModelSource`,
`RealtimeAllowedTool`, `RealtimeEndpointInfo`, `RealtimeTokenResponse`, `RealtimeHandlerOptions`.

Requests:

- `GET` → 200 `RealtimeEndpointInfo`: `{ enabled: boolean, model: string, provider: string, limits: { maxDurationMs,
  idleMs }, allowlist: RealtimeAllowedTool[] | null, agents: string[] }`. Never holds a key; `enabled: false` when the
  key or the provider package is missing.
- `POST` (what the AI SDK session sends itself): body `{ sessionConfig: { tools?, inputAudioTranscription?: { language? } } }`,
  query `?agent=<id>&language=<bcp47>`. Also accepted (the D34 shape): `{ agent?, tools?, language? }`. Body wins over
  the query. Tools are `{ name, description?, inputSchema? | parameters? }`; `parameters` is normalized to `inputSchema`.
  Anything else in the body (instructions, voice, model) is ignored.
- Server side of a POST: drop bridge names from the page's tools, apply the allowlist, the agent's tool selection
  (`selectTools`), drop `delegate_to_*`, append the two bridge tools, convert (`toToolSet` →
  `experimental_getRealtimeToolDefinitions`). Instructions = `buildSystemPrompt(system, path from Referer, agent.instructions)`
  + a "Speak <language>" line + `REALTIME_VOICE_NOTE` + `REALTIME_BRIDGE_INSTRUCTIONS`. sessionConfig = `{ ...opts.sessionConfig,
  instructions, tools, voice?, inputAudioTranscription: { language }, outputAudioTranscription: {} }` → `getToken({ model,
  sessionConfig, expiresAfterSeconds })`.
- `POST` → 200 `RealtimeTokenResponse`: `{ token, url, expiresAt?, tools, limits: { maxDurationMs, idleMs } }`. Nothing else
  from the provider's answer is passed on.

Limits and refusals (JSON `{ error, message? }`): `OPTIONS` 204; 405 `method_not_allowed`; 403 `forbidden` (cross-site,
`isCrossSite`); 413 `request_too_large` (body over `LIMITS.bodyBytes`, `readCappedText`); 400 `bad_request` (not JSON,
schema issues (≤ 10 listed; > 48 tools fails the schema), unknown agent, no agent with `requireAgent`); 503
`voice_not_configured` (missing key/package; the server log names the variable once,
`[web-agents/realtime] realtime voice is off: …`); 502 `voice_failed` (provider refused; log holds its message masked
with `maskProviderKeys` and a request id, the response nothing); 499 `aborted`.

### 3.2 `createRealtimeVoice(options): VoiceEngine` (`@webmcp-agents/voice/realtime`)

`RealtimeVoiceOptions`: `model: Experimental_RealtimeModel` (required; TypeError if continuous, if its connection is
not `client-secret-websocket`, or no `getWebSocketConfig`), `endpoint = "/api/realtime"` (`DEFAULT_REALTIME_ENDPOINT`),
`maxDurationMs = 600000`, `idleMs = 60000`, `sessionConfig?` (instructions/tools/voice stripped), `id = "realtime"`,
`label?`, `fetch?`, `connection?: CreateRealtimeConnection` (test seam), `openMicrophone?` (test seam).

Also exported: `REALTIME_SAMPLE_RATE = 24000`, `confirmationLine(prompt)`, `createSdkConnection`, `capLimits`,
`createSessionBounds`, `DEFAULT_SESSION_LIMITS`, `MAX_DRAIN_MS = 30000`, types `RealtimeMicrophone`, `SessionLimits`,
`SessionBounds`, `BoundReason`, `RealtimeConnection`, `RealtimeConnectionOptions`, `CreateRealtimeConnection`.

Behaviour: `status()` / `subscribe()` do a lazy GET; `enabled: false` → `unavailable`, code `voice_not_configured`.
`start(context)`: mic opens synchronously in the press (24 kHz, 40 ms frames) → GET (limits, allowlist) → AI SDK session
with `api.token = endpoint?agent=<id>&language=<primary subtag>`, sessionConfig `{ ...own, tools: pageTools(context,
allowlist) as definitions, inputAudioTranscription: { language }, outputAudioTranscription: {} }` → `connect({ capture:
false })`; mic frames are sent with `experimental_encodeRealtimeAudio` while connected and unmuted. States: connecting,
listening, thinking (tool running / reply awaited), speaking (SDK playback). Transcripts: user final from
`input-transcription-completed`; agent from audio-transcript/text deltas. Barge-in: speech-started ends the open reply
as interrupted (SDK truncates the audio). Ends: `user`/`closed`, `idle`, `max-duration`, `disconnected` (drop or close
after open; the conversation stays), `error` with code `voice_not_configured` (503), `rate_limited` (429),
`voice_failed`, or the microphone's code. Every exit: bounds stopped, GET aborted, mic stopped, connection closed.

### 3.3 Bridge tools (`@webmcp-agents/voice/realtime`, from `src/bridge`)

| Name | Parameters (JSON Schema) | Result |
|---|---|---|
| `page_tools` (`PAGE_TOOLS`) | `{ type: "object", properties: {}, additionalProperties: false }` | text = JSON `{ tools }`, `structuredContent: { tools: [{ name, description, inputSchema }] }` |
| `call_page_tool` (`CALL_PAGE_TOOL`) | `{ type: "object", properties: { name: string, arguments: object (additionalProperties) }, required: ["name"], additionalProperties: false }` | the tool's own `ToolOutput` via `context.callTool({ id, name, input: arguments ?? {} })`; `Error [invalid_input]` without name; `Error [unavailable]` for a bridge/delegate name or one outside the allowlist (callTool never called) |

Descriptions (verbatim in `BRIDGE_TOOLS`):

- page_tools: "Lists the tools the page has right now, with what each does and the input it takes. Use it after any navigation or when you need a tool that is not in your list; then call one with call_page_tool. Takes no input."
- call_page_tool: "Calls one of the page's current tools by name, for a tool that is not in your own list (it appeared after the conversation started, e.g. after a navigation). Get the names and inputs from page_tools first. Answers with that tool's own result; a tool the page no longer has answers "Error [unavailable]"."

Instruction line (`BRIDGE_INSTRUCTIONS` = `REALTIME_BRIDGE_INSTRUCTIONS`): "Your tool list was fixed when this
conversation started, but the page's tools change as the page changes. After a navigation, or when you need a tool that
is not in your list, call page_tools to see the page's tools now and call one with call_page_tool. A tool in your list
can still have gone from the page: its result then says so."

Helpers for group 11 (ElevenLabs):

- `runBridgeTool(context, { id, name, input }, { allowlist? }): Promise<ToolOutput>`: the one entry for every session
  tool call (bridge or direct); never rejects.
- `resultForModel(output): string`: text parts joined, else structuredContent JSON, else `"Done."`.
- `pageTools(context, { allowlist? }): ToolDescriptor[]`, `mayCall(name, { allowlist? })`, `isBridgeTool(name)`,
  `textResult(text, isError?, structuredContent?)`, `unavailableResult(name)`, `BRIDGE_TOOL_NAMES`, `BRIDGE_TOOLS`.
- Types `BridgeToolDefinition { name, description, parameters }`, `AllowedPageTool { name, description?, inputSchema? }`,
  `BridgeOptions { allowlist?: AllowedPageTool[] | null }`, `PageToolsResult { tools }`.

### 3.4 Bounds

`DEFAULT_SESSION_LIMITS = { maxDurationMs: 600000, idleMs: 60000 }`. The engine uses `capLimits(own, endpoint)`: per
field the smaller of the valid (positive, finite) values, else the default; the endpoint's are GET's `limits` (from
`createRealtimeHandler`'s `maxDurationMs` / `idleMs`). `createSessionBounds(limits, onEnd(reason))` →
`{ start(), activity(), hold(): release, stop() }`: idle runs only after `start` and while nothing is held (audio
playing, a tool running, a reply awaited or open, the person mid-speech hold it); at max duration it ends at once if
nothing is held, else when the last hold is released, at most `MAX_DRAIN_MS` (30 s) later. Reasons: `"idle"`,
`"max-duration"`. The token's `expiresAt` only bounds connecting; the engine enforces the session length.

## 4. Deviations

- D34's POST body `{ agent, tools }` cannot be used as is: the AI SDK session posts `{ sessionConfig }` itself and
  validates/strips the answer. Tools ride in `sessionConfig.tools`, agent and language in the query; limits and the
  allowlist come from a GET. The handler accepts both shapes.
- Playback is the AI SDK session's own (it truncates the model's reply on barge-in), not voice's `createPlayback`.
  Capture is voice's `openMicrophone`.
- The allowlist is enforced twice: server-side at minting (tools list) and client-side in the bridge (from GET), since
  `call_page_tool` reaches tools the server never saw.
- Skills and sub-agents do not apply to hosted sessions (no chat tool loop); delegates are dropped.

## 5. Risks / unverified (10.6)

- The confirmation line is a `response-create` with per-reply instructions; whether each provider accepts it while a
  function call is pending is unverified.
- The AudioContext is created after an await (GET + token): relies on sticky user activation.
- More than 48 page tools fails the request schema (400).
- Google/xAI token-time config (instructions/tools in `getToken`) unverified against live providers.
- AI SDK realtime is experimental (`ai@7.0.163`); `realtime-sdk.test.ts` pins the names and shapes used.

## 6. Tests

`packages/voice/test/bridge.test.ts`, `realtime-voice.test.ts`, `realtime-bounds.test.ts`, `realtime-sdk.test.ts`;
`packages/chat/test/realtime-handler.test.ts`. Written, not run (brief).

## 7. Shared-file edits (turn 2: all applied)

1. `packages/chat/src/server/index.ts`: exports `createRealtimeHandler`, `DEFAULT_REALTIME_MODEL`, `REALTIME_LIMITS`,
   `REALTIME_BRIDGE_TOOLS`, `REALTIME_BRIDGE_INSTRUCTIONS`, `REALTIME_VOICE_NOTE`, types `RealtimeAllowedTool`,
   `RealtimeEndpointInfo`, `RealtimeHandlerOptions`, `RealtimeModelSource`, `RealtimeRequestContext`, `RealtimeTokenResponse`.
2. `packages/chat/src/vite/index.ts`: `realtimePath` (default `"/api/realtime"`, `false` serves none) and `realtime`
   (handler options). The dev handler gets the plugin's `agents` and `tools`, `requireAgent` when there are agents.
3. `packages/vercel-api/src/voice.ts` + `index.ts`: `createVercelRealtimeRoute({ app, env?, agents?, tools?, model?, voice? })`
   → `{ GET, POST, OPTIONS }`. Guard: `originGuard` + per-IP `REALTIME_RATE_LIMIT_PER_MINUTE` (10 requests) /
   `_PER_DAY` (60), fail open. Budget: `REALTIME_RATE_LIMIT_GLOBAL_DAILY` (200 sessions, fail closed) in
   `beforeProvider`. `WEB_AGENTS_REALTIME_MODEL`, `WEB_AGENTS_REALTIME_VOICE`, `WEB_AGENTS_REALTIME_MAX_MINUTES` (10),
   `WEB_AGENTS_REALTIME_IDLE_SECONDS` (60). No observability: minting is not an AI SDK generate call.
4. `packages/voice/test/bridge-copies.test.ts`: the server's copies equal voice's `BRIDGE_TOOLS` / `BRIDGE_INSTRUCTIONS`.
5. `docs/more/voice-mode.mdx`: "Hosted realtime" section (the `{/* group 10 */}` placeholder replaced; ElevenLabs untouched).
6. `docs/security/limits.mdx`: "Hosted realtime voice" section, before "The telemetry relay".
7. `apps/docs/scripts/check-docs.mjs` OPTION_TYPES: `RealtimeHandlerOptions`, `RealtimeVoiceOptions` (after SpeechHandlerOptions).
8. README rows: `docs/reference/chat/README.md` (createRealtimeHandler, before createSpeechHandler);
   `docs/reference/voice/README.md` (createRealtimeVoice, Bridge tools, before splitSentences). meta.ts files have no
   page lists.
9. `docs/more/deploy.md`: a realtime table (keys `OPENAI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` / `XAI_API_KEY`,
   the `WEB_AGENTS_REALTIME_*` and `REALTIME_RATE_LIMIT_*` variables) before "On Vercel, set the key…". The examples'
   `.env.example` files are left to their groups.

## 8. Review fixes (turn 2, matched to group 7's)

1. Missing key logged on GET: the page probes GET first and never POSTs after `enabled: false`, so GET now logs it
   (once, shared with POST). Test: the "names a missing key only in the server log" case asserts the warning after GET.
2. Budget after validation: new option `beforeProvider(req, { model, agent?, tools })` (`RealtimeRequestContext`, the
   tool count only), run after every check and after the tools are built, right before `getToken`. vercel-api's budget
   lives there. Tests: chat "asks beforeProvider only for a request that passed every check…", vercel-api
   `test/realtime.test.ts` "spends the daily budget only on sessions it mints".
3. Masking: the mint failure's message goes through `maskedProviderError` and the log line through `maskProviderKeys`.
   The handler records no telemetry and no content anywhere (no AI SDK generate call, no span); instructions, tool
   inputs and transcripts never reach the server after minting (the browser talks to the provider). Existing test
   "masks the key in a provider error…".

Confirmed, with tests:
- The token response never holds the key: chat "never puts the provider key in a response body or header"; vercel-api
  "mints a same-origin session and never answers with the key".
- `call_page_tool` reaches only allowed tools: voice `bridge.test.ts` "keeps to the server's allowlist…" (bridged and
  direct calls refused, `page.calls` empty).
- A confirm-gated tool called by voice waits for the trusted click: new `packages/chat/test/realtime-confirm.browser.test.tsx`
  (a real `requireConfirmation` tool and core's gate, called through `mockVoice` over `useAgentSession().openVoice`;
  the agent's words, the person's "yes, confirm" transcript and two scripted clicks leave it parked; `userEvent.click`
  runs it once). Plus voice `realtime-voice.test.ts` "says a parked confirmation needs a click; nothing it hears
  confirms it".

Typecheck (turn 2): vercel-api clean; chat clean in group 10's files (left: `test/voice-mode.browser.test.tsx`, group
9's, `brief` missing in a `ModelChoice`); voice clean in group 10's files (left: `test/cascade.chat.browser.test.ts`,
group 9's, cannot resolve `@webmcp-agents/core`: voice has no core dependency). No test run.

## 9. Review of hosted realtime: eleven defects (all checked against the code and the installed SDK)

1. xAI gets none of the server's instructions: TRUE. `@ai-sdk/xai` 5.0.39 `dist/index.js`, `XaiRealtimeModel.doCreateClientSecret`:
   `const body = {}; if (options.expiresAfterSeconds != null) body.expires_after = { seconds: … }` — `sessionConfig` is
   never read. xAI's docs agree: `/v1/realtime/client_secrets` "Does not support "session" or "expires_after.anchor"
   fields" (docs.grok.com, ephemeral tokens). Fix: `REALTIME_NOT_READY` + `realtimeNotReady(provider)` in
   `server/models.ts` (the xAI loader kept); `providersFor("realtime")` is now `["openai", "google"]`; an `xai/…` id still
   parses (no throw at creation) but `voiceModelAvailability` answers `enabled: false` with the reason, so GET reports
   not enabled, POST 503 `voice_not_configured`, the reason logged once. An app's own factory with `provider: "xai"` is
   kept off the same way. Docs: reference page Notes, voice-mode.mdx, deploy.md, limits.mdx. Spec: R-VOICE-8 / D34's
   provider list should drop xAI until its client secret takes a session. Tests: chat "keeps xai/ realtime off…",
   models.test.ts "keeps an xai/ realtime id parseable but not enabled…" (and its `providersFor("realtime")` line changed:
   the one edit in that file).
2. Bounds only in the browser: TRUE, and no provider lets the mint bind a session length. OpenAI: `expires_after`
   bounds creating sessions only ("The session itself may continue after that time once started"); max session 60
   minutes; the client can override the minted config with `session.update`. Google: the setup is locked at mint
   (`bidiGenerateContentSetup`, the constrained endpoint); `@ai-sdk/google` sets `expireTime` = window + 30 min with
   no option; audio-only sessions 15 min without compression, connections ~10 min. Nothing to bind through the SDK,
   so docs now say the truth: limits.mdx (a provider table with sources), the handler's TSDoc for `maxDurationMs`,
   `idleMs`, `expiresAfterSeconds`, the reference page's rows and Notes, voice-mode.mdx. Wrong sentence in D37:
   "both are options on the engine and capped by the endpoint (the token's lifetime)." The endpoint caps only what an
   honest page asks for, and the token's lifetime bounds connecting, not the session.
3. Google token not one session: TRUE. `@ai-sdk/google` 4.0.113 `GoogleRealtimeModel.doCreateClientSecret` posts
   `{ uses: 0, expireTime, newSessionExpireTime, bidiGenerateContentSetup }` with `uses` hard-coded; provider options
   go into the setup, not the top level, so `uses: 1` cannot be passed. Google's docs give `uses: 1` as the default
   ("can only be used to start a single session") and do not define `0`. Not fixable without bypassing the SDK:
   documented (limits.mdx, reference Notes: keep `expiresAfterSeconds` short on Google). No code test (nothing to run).
4. Unbounded tool results by voice: TRUE. `BRIDGE_LIMITS` (new export, bridge names unchanged): text 4000 with
   "…(truncated)", structured content ≤ 8192 JSON chars else dropped, ≤ 48 tools, descriptions ≤ 1024, a schema > 8192
   left out; `page_tools` answers `omitted` when it left tools out. The engine's start-time tool list goes through
   the same caps (it also stops a > 48-tool page from failing the endpoint's schema). Chat exports none of
   `MAX_TOOL_TEXT` / `fitStructuredContent` / `LIMITS` from a browser entry, so the values are mirrored;
   `bridge-copies.test.ts` checks them against `@webmcp-agents/chat/server`'s `LIMITS` (MAX_TOOL_TEXT by value).
   REQUEST: export `MAX_TOOL_TEXT`, `toolOutputForModel` and `LIMITS` from `@webmcp-agents/chat/agent` (isomorphic) so
   the bridge can import them. Tests: bridge "keeps a result within the typed chat's limits…", "caps the tool listing…".
5. Holds that never release: TRUE. `REPLY_WAIT_MS` (15 s) after speech-stopped with no response-created clears the
   wait; `SPEECH_HOLD_MS` (2 min) caps a speech hold without speech-stopped; `mute(true)` releases the speech hold and
   an awaited reply (not an open response). Tests (bounds): "stops waiting for a reply the provider never starts…",
   "muting mid-sentence releases…", "a speech hold without speech-stopped lasts at most SPEECH_HOLD_MS".
6. Browser overwrites the server's settings: TRUE. GET now has `fixed` (the keys of the handler's `sessionConfig`);
   the engine deletes those keys from its session.update (tools excepted: the SDK sends the token response's tools).
   Tests: chat "names the session settings it fixed…", voice "leaves out of its session.update every setting the
   server fixed…".
7. Out of order after a tool-only response: TRUE. Fixed in the engine alone: `onToolCall` marks the reply open
   (`reply ??= …`), so that response's `response-done` calls `endReply` and the next words open a new message after
   the person's. No change to group 9's `voice-bridge.ts`. Test: "closes a response that was only a tool call…".
8. Late audio after barge-in: TRUE (the SDK plays every `audio-delta` through its private `handleReducerEffect`).
   On speech-started with a response open the engine calls `connection.cancel(responseId)`: `response-cancel` is sent
   and the connection drops that response's later `audio-delta`s before the SDK sees them (`dropCutAudio` wrapping the
   SDK's private `handleServerEvent`; `realtime-sdk.test.ts` pins that it exists). `RealtimeConnection` gained
   `cancel` (internal seam; scripted connections updated). Tests: barge-in test extended (`cancelled: ["r1"]`),
   "cancels nothing when the person talks with no response open", SDK "has the one server-event entry…".
9. Custom model's key not masked: TRUE. For `model: { realtime, … }` the mint failure is logged as
   `status <n>, code <provider code>` only (`statusAndCode`); env models keep the masked message. Load errors are now
   masked too. Test: "logs only the status and code of an app's own model's failure…".
10. `logged` grows: TRUE. Only once-lines are remembered now. Test: "logs every failed mint, but remembers only once-lines".
11. No signal to `getToken`: PARTLY. The SDK's `getToken({ model, sessionConfig, expiresAfterSeconds })` takes no
   abort signal (`RealtimeFactoryV4GetTokenOptions`), so an in-flight mint cannot be cancelled. The handler checks
   `req.signal.aborted` right before the call (nothing minted) and after it (499, the credential dropped). Minting a
   credential is not itself billed by OpenAI or Google; the session is. Test: "mints nothing for a request that is gone…".

Files changed (review): `packages/chat/src/server/realtime-handler.ts`, the realtime rows of `server/models.ts`
(`REALTIME_NOT_READY`, `realtimeNotReady`, `providersFor`, `voiceModelAvailability`), `test/models.test.ts` (the
realtime assertion + one test), `test/realtime-handler.test.ts`; voice `src/bridge/{bridge,index}.ts`,
`src/realtime/{realtime-voice,session,index}.ts`, tests `bridge`, `bridge-copies`, `realtime-voice`,
`realtime-bounds`, `realtime-sdk`, `realtime-fakes`; docs: the reference pages (handler, voice, bridge), the realtime
sections of voice-mode.mdx and limits.mdx, deploy.md's realtime rows. New exports: `BRIDGE_LIMITS`, `REPLY_WAIT_MS`,
`SPEECH_HOLD_MS` (voice/realtime), `RealtimeEndpointInfo.fixed`. Typecheck: chat and voice clean. No test run.

## 10. Fix pass (first full run): three failing tests, all test-side

- chat `realtime-handler` "refuses at creation a provider that cannot mint…": asserted the pre-review list (`openai.*google.*xai`).
  xAI is off since §9.1, so it now asserts the message's exact list, `Providers with a realtime session credential: openai, google.`
- chat `realtime-handler` "masks the key in a provider error…": it used an app-supplied model, which §9.9 deliberately logs as status + code
  only. It now covers both paths: an env-keyed `openai/gpt-realtime` (fetch stubbed to a 401 echoing the key) logs the provider's text
  with the key masked; an app-supplied model logs `status 401` and the request id, without the provider's text or the key.
- voice `realtime-bounds` "at the maximum length…": the test sat silent for 100 s with a 60 s idle limit, so it ended `idle` before the
  maximum could fire. The idle limit is now 300 s (endpoint and engine), so only the maximum length ends it. The engine was right.
Both files pass twice in a row.

## 11. Fix pass: page_tools listing cut mid-JSON (found by group 11)

Real: `onToolCall` returned `resultForModel(output)` for `page_tools`, and `resultForModel` caps text at
`BRIDGE_LIMITS.text` (4,000), so a listing of many tools reached the model as broken JSON. Fix in `realtime-voice.ts`
only, the same as group 11's `forModel` in `elevenlabs-voice.ts`: a successful `page_tools` listing is passed whole (the
bridge already bounds it: 48 tools, descriptions 1,024, schemas 8,192, `omitted`); every other result still goes
through `resultForModel`. Both engines now behave the same; `bridge.ts` is unchanged. Test: realtime-voice "gives the
model a page_tools listing longer than the text cap whole…" (50 tools, listing > 4,000 characters parsed, `omitted: 2`,
an ordinary long result still ends "…(truncated)"). The file passes twice in a row; voice typechecks.
