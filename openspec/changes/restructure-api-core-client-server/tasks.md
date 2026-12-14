# Tasks

Three phases on one branch (D24). Each phase uses only what it and earlier phases added, and ends green on
`pnpm check` and `pnpm e2e` locally, with a commit; no task waits on a later phase or on CI. One pull request is
opened when phase 3 is complete, or as a draft at the start of phase 3 if CI must be green before the last steps
(then marked ready in 3.14). Heavy jobs (type-check, tests, build, e2e) run one at a time, each with a timeout.

## 1. Phase 1: the server (breaks nothing)

- [x] 1.1 `defineWebAgent` keeps the `WebTool` objects it is given and gains `ui?: string[]` (D8, R-AGENT-2,
  R-UI-8); ids still work; a filter function still works in this phase. Verify: unit tests for an object, an id, a
  server tool id and `ui` in `agent.test.ts`.
- [x] 1.2 `createWebMCPAgentServer` returning `{ fetch, GET, POST, OPTIONS }`, the router by method and last segment
  (D1, D2), features on by presence (D3), shared options (`env`, `guard`, `redact`, `waitUntil`), `before` (D15),
  the pipeline order (D4), built on the existing handler cores, exported from `@webmcp-agents/chat/server`
  (R-SRV-1 to R-SRV-5, R-SRV-3 a feature left out is off). Verify: Node tests for every route, 404/405, a feature left out, a server mounted at
  `/api/agents` and at `/agents`, and `before` called with each feature.
- [x] 1.3 Server `models` by name, first is default, start-up check of each `provider/model`, typed completion of
  `model` per provider (R-CMODEL-1, R-MODEL-12, R-MODEL-14); `400 model_not_allowed` with the names on an unknown
  name (R-CMODEL-4). Verify: Node tests and a `tsd`-style type test in `server/models.test-d.ts`.
- [x] 1.4 The manifest v1 (D5, R-MAN-1, R-MAN-3), `manifest: { models: false }`, missing keys named once in the log and
  `enabled: false` in the manifest, `onSecret(value)` (R-SRV-9, R-MODEL-9). Verify: Node tests of the manifest shape,
  the opt-out, a missing key, and `onSecret` receiving each key value.
- [x] 1.5 Sessions by default on the new server: cookie `Path` the base path, secret from `WEB_AGENTS_SESSION_SECRET`,
  start-up throw in production, random key and one log line in development, `session.challenge { public, verify }`
  with the public part in the manifest and the token read from the library's challenge header (D6, R-ACC-1 to
  R-ACC-3). Verify: Node tests for issue, verify, expiry, `401 session_required`, the production throw and a
  challenge that refuses.
- [x] 1.6 `limits` and `LimitStore` with the in-memory default, `guard`, production from `NODE_ENV` only (D7,
  R-ACC-4 to R-ACC-7). Verify: Node tests for each limit, `429` with `Retry-After`, a store that throws (served,
  logged once), and a fake store receiving the documented keys.
- [x] 1.7 The allowlist from the registered agents: objects pin description and schema, ids allow the page's own, no
  agents means every page tool with the development log, an unknown agent id is `400`, a call outside the list is
  `Error [unavailable]` (D8, R-AGENT-3 to R-AGENT-5); catalog components allowed by the chat's `ui` and narrowed by
  the agent's (R-UI-8); sub-agents stay browser runs, each step a request under its own id (R-AGENT-6). Verify:
  Node tests in `allowlist.test.ts` for each case, including sub-agents.
- [x] 1.8 `defineServerTool` and server `tools`: id checks at start-up, a page tool with the same id dropped, input
  validated (`Error [invalid_input]`), `execute(input, { request, session })`, the step goes on within `maxSteps`
  (D9, R-STOOL-1 to R-STOOL-4). Verify: Node tests with `mockModel` scripting a server tool then a page tool in one
  request.
- [x] 1.9 Sealed results: seal, open on the next request, `400` on an edited copy, "no longer available" across
  sessions and secrets, `display` and "✓ done", redaction of input and `display` in every sink (D10, R-STOOL-5,
  R-STOOL-9, R-RED-10). Measure the sealed overhead and raise `chatRequestSchema`'s size cap by exactly that.
  Verify: Node tests for each case and a test that no sealed result's plain text reaches a span or log.
- [x] 1.10 `confirm: true` on server tools through the chat-answered path, sealed input, the next request runs it
  once, Decline answers the model, a changed input is `400` (D12, R-STOOL-6, R-HITL-7); on-device runs skip server
  tools with one console note (R-STOOL-7). Verify: Node tests on the server; a browser test that a trusted click on
  the card's Confirm runs it and a scripted `.click()` does not.
- [x] 1.11 Where a tool ran: `providerExecuted` on the wire, `runsOn` on run events, the chat's step row labelled
  `page` / `server` with `display`, no cursor for server tools, devtools log and the server's `execute_tool` span
  under the step (D11, R-ORIGIN-1 to R-ORIGIN-3, R-CHAT-13, R-RUN-5). Verify: browser test of a run with one tool
  of each kind; telemetry test of one trace holding both spans.
- [x] 1.12 `voice: { transcription, speech, realtime: { provider, model } }` behind the router; the realtime route
  gives the session only the requesting agent's tools (D13, R-VOICE-8). Verify: Node tests per voice route, and a
  realtime test that a page tool outside the agent's list is not in the minted session.
- [x] 1.13 The `telemetry` option and the relay at `/telemetry`; the manifest says whether it is on (R-SRV-10,
  R-EXP-8 server side). Verify: Node test posting spans to the route and reading them from the in-memory exporter.
- [x] 1.14 `toNodeHandler` on the shared Node bridge, with a parsed body re-serialized (D16, R-SRV-6). Verify: Node
  tests through Express and Fastify (`reply.hijack()`), and one with `req.body` already parsed.
- [x] 1.15 `webMCPAgents({ entry })` in `@webmcp-agents/chat/vite`: loads `entry` with Vite's SSR loader, mount path
  from the entry's location, the `VITE_*` secret guard, the model check at start (D14, R-SRV-11, R-SKILL-12,
  R-MODEL-14). Verify: a Vite test server serving the manifest and a chat step from a fixture entry, and a reload
  after the entry changes.
- [x] 1.16 The phase 1 bridge in `createCloudAdapter` (reads the session from the parent manifest, D18) and
  `turnstileHeaders` sending the library's challenge header too (D25). Verify: browser tests of today's adapter
  against the new server, with and without a challenge, and against `createChatHandler` (unchanged).
- [x] 1.17 Move the examples to `createWebMCPAgentServer`, ecommerce first, then flights, playground, nextjs: one
  server file each (`api/agents/[...path].ts` or the Next.js catch-all route), `webMCPAgents({ entry })` in Vite
  apps, `session.challenge` with a Cloudflare `verify` in app code, the Next.js `onSecret` taint replacing
  `lib/env.server.ts`, and one server tool with `display` in ecommerce (`check_stock`). Verify: `pnpm e2e` and a
  live run of each app in agent-browser: a page tool with the cursor, the server tool's labelled row, a confirm.
- [x] 1.18 Delete `packages/vercel-api` once no example imports it (A4); update `knip.json`, `konsistent.json`,
  `pnpm-workspace.yaml`, `vercel.json` files. Verify: `pnpm knip` and `pnpm konsistent` pass.
- [x] 1.19 Docs for phase 1: the server page (one file, routes, options), framework recipes as type-checked files in
  `docs/_examples` (Next.js, React Router, Hono, Bun, Deno, Express, Fastify, NestJS, RelKit `[[...parts]]` with
  `GET`/`POST`), inside an existing backend (P1b) and the proxy recipe (R-SRV-7, R-SRV-8, R-SRV-12), access (sessions,
  challenge, limits, `LimitStore`), server tools with the risk and the two defaults (R-STOOL-8), reference pages for
  each new export. Verify: `pnpm --filter @webmcp-agents/docs-examples typecheck`, `check-docs.mjs`, docs build.
- [x] 1.20 Phase 1 gate: `pnpm check`, then `pnpm e2e`, one at a time. Commit "phase 1". Verify: both green, and
  `git diff a173525 --stat -- packages/*/src/index.ts` shows only additions to public entries.

## 2. Phase 2: the client (old props warn)

- [x] 2.1 The provider's `endpoint` (default `/api/agents`) and `challenge`; one manifest `GET` per mount, again on a
  `401`; `useWebAgents({ optional })`, `enabledTools`, `manifest`; `useOptionalWebAgents` and `useEnabledTools` warn
  once in development (D17, R-MAN-2, R-MAN-4, R-CUSTOM-5, R-ACC-3). Verify: browser tests of one request per mount,
  the retry on `401`, the challenge running before the `GET`.
- [x] 2.2 Every URL derived from `endpoint`: the chat adapter, transcriber, speaker, realtime, relay; per-engine
  `api` / `endpoint` options still work and warn (R-MAN-4, R-EXP-8). Verify: browser test with `endpoint="/agents"`
  that every request goes under it.
- [x] 2.3 `model` on `AgentChat`, `useAgentChat`, `useWebAgent` (name or list, a switcher for a list); the three page
  checks with their exact messages; `adapter` / `adapters` still work and warn (R-CMODEL-2, R-CMODEL-4,
  R-CMODEL-6). Verify: browser tests for each check and the switcher.
- [x] 2.4 `llm` with `createLocalLLM` (from `@webmcp-agents/local-agent` in this phase), `model` + `llm` as a switcher,
  `Register` typing (D19, R-CMODEL-3, R-CMODEL-5); `createLocalAdapter` still works and warns. Verify: a type test
  for a registered and an unregistered app; a browser test with a stub LLM.
- [x] 2.5 Voice from the manifest: dictation, read-aloud and realtime offered with no engine passed, an app's engine
  wins, the realtime provider package loaded by literal `import()` with the missing-package message (D13, R-STT-1,
  R-TTS-1, R-VOICE-1, R-VOICE-7); `createRealtimeVoice` in the app still works and warns. Verify: browser tests with
  `mockVoice` / `mockSpeechServer` for each case, and one with the provider package missing.
- [x] 2.6 `useDictation`, `useVoiceMode`, `useReadAloud` take `chat`; the five helper hooks' values merged into their
  results and the hooks warn (R-CUSTOM-1, R-CUSTOM-2). Verify: browser tests of each hook with only `chat`.
- [x] 2.7 `MicButton`, `ReadAloud`, `VoiceControl` show their own download card and read language and name from the
  controls; the props helpers take an options object; the `*Download` components warn (R-CUSTOM-3). Verify: browser
  tests of each control through a download.
- [x] 2.8 Quote controls as one object for `QuoteButton` and `QuoteChips`; `QuoteChips sent`; `SentQuotes` warns
  (R-CUSTOM-4, R-SEL-4). Verify: browser tests in `selection/`.
- [x] 2.9 A self-hiding declarative form stays registered until its call answers (D21); `useEnableTools`,
  `EnableTools`, `useAnswerGrace`, `useAgentSession` warn (R-CUSTOM-6); `useToolAnswer` stays, unwarned, for native
  Chrome (D21). Verify: a browser test of a form that removes itself on submit and still answers; the playground's
  `apply_promo` e2e.
- [x] 2.10 Devtools options on the provider's `devtools` prop; `installAgentConsole` folded into
  `installWebAgentsDevtools`; `<WebAgentsDevtools />` warns (R-CUSTOM-7). Verify: react's devtools test project.
- [x] 2.11 Agents: a `tools` function and a provider id as an agent's `model` work and warn; a name is checked against
  the server's `models` at start-up (D20, R-AGENT-2, R-AGENT-8). Verify: Node tests for each.
- [x] 2.12 Move the examples and the registry blocks (and their Next.js copies) to the phase 2 APIs: no adapter, no
  engine endpoints, the provider's `challenge`, `model` names, voice from the manifest. Verify: `registry:test`,
  `pnpm e2e`, and a live run of each app in agent-browser including dictation and voice mode where the app has them.
- [x] 2.13 Docs for phase 2: chat model selection, voice from the server, custom chat (hooks, controls, quotes),
  devtools; each warning's text has a docs anchor. Verify: docs-examples typecheck and the docs build.
- [x] 2.14 Phase 2 gate: `pnpm check`, then `pnpm e2e`. Commit "phase 2". Verify: both green, and no example prints a
  deprecation warning in development.

## 3. Phase 3: three packages (the breaking release)

- [x] 3.1 Open the draft pull request now if CI must run before the last steps (D24). Create `packages/core`
  (existing, gains `agent`, `redact`, `polyfill`, `testing` entries), `packages/client`, `packages/server` with
  package.json `exports` (source condition first), tsdown, vitest and tsconfig (R-PKG-1). Verify: `pnpm konsistent`
  and an empty build of each.
- [x] 3.2 Move the code: react, chat (UI, headless root, `ui`, locales), tools, voice, local-agent, telemetry,
  devtools into `client`; chat/server, chat/vite and server telemetry into `server`; agent definitions and model id
  types into `core/agent` (R-PKG-13 to R-PKG-16, R-AGENT-1). Verify: every package's tests pass from their new
  homes.
- [x] 3.3 Renames: `createServerTranscriber`, `createServerSpeaker`, `Server*` types; no vendor, platform or "cloud"
  in any package, entry, export or option name (R-PKG-3, R-PKG-4). Verify: a script listing every export and option
  key from the built `.d.ts` files finds none of the banned words.
- [x] 3.4 Tiers: entries export Main and Reference only, Reference tagged `@remarks Reference`; the voice roots lose
  their `export *`; semconv only in `client/telemetry/semconv` (D22, R-PKG-5, R-PKG-17 to R-PKG-21, R-EXP-8). Verify:
  `pnpm knip` and a test comparing each entry's export list to the tables.
- [x] 3.5 Remove what phases 1 and 2 replaced: the four handlers and `webAgentsChatDev`, guard functions,
  `defineObservability`, model and key helpers, `createCloudAdapter`, `createRealtimeVoice`, `adapter` / `adapters`,
  per-engine `endpoint`, `tools` functions, provider ids as agent models, Turnstile code, the warning shims, the
  `@webmcp-agents/polyfill` package (R-PKG-18 to R-PKG-22, R-CMODEL-6). Verify: `pnpm typecheck` and `pnpm test`.
- [x] 3.6 ElevenLabs out of the packages: the engine, handler and setup move into the Next.js example as app code
  against the voice-engine interface (REMOVED R-VOICE-10, R-PKG-22). Verify: the Next.js example's ElevenLabs voice
  mode works live with `ELEVENLABS_AGENT_ID` set, and is absent without it.
- [x] 3.7 Testing kit split into `core/testing`, `client/testing`, `server/testing`; repo tests import them
  (R-TEST-1, R-TEST-7, R-TEST-11). Verify: `pnpm turbo run test` from a clean checkout with nothing built.
- [x] 3.8 Lint: `client` ↔ `server` rule, existing `noRestrictedImports` re-pointed (OpenTelemetry only in
  `client/telemetry` and `server`, provider SDKs only in `server`, no runtime import of a testing entry) (R-PKG-2,
  R-TEST-7). Verify: a deliberate bad import in each direction fails `pnpm lint`, then is reverted.
- [x] 3.9 Tooling: `knip.json` (drop phase 2's `ignoreDependencies: ["@webmcp-agents/voice"]` on chat: the voice peer
  becomes part of `client`), `konsistent.json` (locale path, three packages), `biome.json`, `turbo.json`,
  `scripts/release.mjs` (three packages), size budgets per entry, optional peers (R-PKG-6, R-TOOL-1), `check-exports`,
  CLAUDE.md. Verify: `pnpm knip`, `pnpm konsistent`, `pnpm turbo run check-exports`, the size scripts.
- [x] 3.10 Examples, registry blocks and their Next.js copies, `apps/docs`, `docs/_examples`, `capture` on the new
  imports (by running the codemod from 3.11 first, then fixing what it lists). Verify: `pnpm typecheck`,
  `registry:test`, `pnpm e2e`, and the four apps live in agent-browser.
- [x] 3.11 The codemod and `scripts/migration/map.json` (D23, R-PKG-9), shipped as a `bin` of `@webmcp-agents/core`.
  Verify: fixture tests of every row of the map, and a run on the repository's own examples (3.10).
- [x] 3.12 Docs for phase 3: the generated migration table, every reference page moved to its new entry, the
  package overview, installation pages per framework. Verify: `generate-partials.mjs --check`, `check-docs.mjs`,
  docs build.
- [x] 3.13 Changesets for `core`, `client`, `server` with the version chosen for V1, and the release notes linking
  the codemod and the migration table. Verify: `pnpm release:status` shows three packages at that version.
- [ ] 3.14 Phase 3 gate: `pnpm check`, then `pnpm e2e`, then a live check of the four apps (cursor, chat, a server
  tool with confirm, voice). Open the pull request, or mark the draft ready. Verify: CI green on the pull request.
