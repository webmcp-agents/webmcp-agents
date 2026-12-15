# Design

Motivation and scope: see `proposal.md`. Requirements: see `specs/` (R-numbers). This file decides how, says what
each phase ships, records where the change departs from the source plan, and maps every plan point to where it
lands. Plan points are `P0a`…`P25`, the plan's agreed decisions `A1`…`A16`, its open questions by their IDs, review
items `I1`…`I12`, and this file's decisions `D1`…`D24`.

## Context

### Where things are today (`main` at `a173525`, v0.8.0)

- `defineWebAgent` (`packages/chat/src/agent.ts:54,78,193`) takes `tools` as ids, `WebTool` objects or a filter
  function, and stores only ids. `buildAllowlist` (`packages/chat/src/server/allowlist.ts`) pins a `defineWebTool`
  tool's description only when it comes through the handler's own `tools` option; agents' ids are allowed with the
  page's description.
- Server-run tools exist only for skills: `serverTools` in `server/web-agent.ts:41-86`, passed at `handler.ts:607`;
  a skill load keeps the model step going inside the same request. `maxSteps` defaults to 8, an agent's own wins
  (`handler.ts:576`). Skill text is kept out of the browser by `hideSkillText` / `rehydrateSkillCalls`
  (`server/skills/tools.ts`, R-SKILL-4).
- Sessions (`server/session.ts`): a random id in an httpOnly, HMAC-signed cookie, `Path=` the `GET`'s path, ttl
  1800 s, maxAge 86 400 s, `401 session_required`; options `secret` (falls back to a random per-process key),
  `verify`, `turnstile` (`server/turnstile.ts`).
- Five `GET` probes: `handler.ts:474`, `transcription-handler.ts:263`, `speech-handler.ts:166`,
  `realtime-handler.ts:343`, `elevenlabs-handler.ts:180`.
- The Vite dev plugin (`packages/chat/src/vite/index.ts`) takes its own copy of agents, tools and skills; its Node
  bridge is `vite/node-bridge.ts`.
- `packages/vercel-api` (private) composes `originGuard`, `rateLimitGuard`, `sessionGuard`, `budgetGuard`,
  `composeGuards`, `createLimiter` (Upstash) / `createMemoryLimiter`, reads `VERCEL_ENV`, and wraps six handlers as
  `createVercel*Route`. Every example depends on it.
- The voice root is six `export *` lines (`packages/voice/src/index.ts`); telemetry's root re-exports `./semconv`.
- Eleven packages under `packages/`; examples import from seven of them.

### Constraints

- CLAUDE.md's architecture rules hold throughout: tools are pure, only core/devtools/chat touch
  `document.modelContext`, only the person confirms, `client` code is SSR-safe, provider SDKs load by literal
  `import()` on the server only.
- The machine is shared: heavy jobs (type-check, test suite, build, e2e) run one at a time with a timeout.

## Goals / Non-Goals

**Goals:**

- Every requirement in `specs/` met by the end of phase 3, with phases 1 and 2 each green on their own.
- Every plan point and every row of every plan "Changes" table accounted for (the coverage matrix below).

**Non-Goals:**

- A client plugin model (A6, withdrawn) and a shared agent config file (`defineAgentConfig`, rejected).
- The naming prefix rule and the final name of `useWebAgents` (C5), CI dependency rules other than
  `client` ↔ `server` and the existing re-pointed ones, a docs restructure, a NestJS module, several realtime models
  per server (R2), server tools on an on-device model (S1).

## Decisions

### D1. The server is an object with `fetch` and method handlers (I8)

`createWebMCPAgentServer` returns `{ fetch, GET, POST, OPTIONS }`, all bound to one router. Bun, Deno and Hono take a
default export with `fetch`; Next.js destructures the methods; RelKit and React Router call `fetch`.
`toNodeHandler` takes the same object. Rejected: a bare function with properties attached (two ways to call it, and
`export default fn` is not what Bun/Deno expect).

### D2. Routing by method and last segment

`GET` whose last segment is not a feature name serves the manifest, wherever the server is mounted; `POST` is matched
by last segment (`chat`, `transcribe`, `speech`, `realtime`, `telemetry`); `OPTIONS` answers preflight; anything else
is 404 or 405. The base path is the request path minus a matched feature segment, and becomes the session cookie's
`Path`, so one session covers every route (I5). Rejected: a `basePath` option (one more thing to keep in step with the
file's location). A mount path that itself ends in a feature name is documented as unsupported.

### D3. One options object, features on by presence

Options: `agents`, `tools`, `skills`, `models`, `voice` (`transcription`, `speech`, `realtime: { provider, model }`),
`telemetry`, `session` (`secret`, `ttl`, `maxAge`, `challenge`), `limits`, `guard`, `before`, `env`, `redact`,
`waitUntil`, `onSecret`, `manifest` (`models: false` hides model names, Q5). Internally the router builds today's
handlers' cores (chat, transcription, speech, realtime, relay) from the shared options, so the feature logic is reused,
not rewritten. Rejected: per-feature option bags (the problem P1 describes).

### D4. Request pipeline order

Origin check → `guard` → session (issue on manifest `GET`, verify on `POST`) → `limits` → body validation → `before`
(per model or provider call) → feature. Cheap refusals come first, and `before` sees a validated request and the
session id.

### D5. The manifest is assembled at start-up

Built once from the options when the server is created (agents flattened with their sub-agents, model names, voice
features, challenge public part); `enabled` flags reflect key availability checked at start-up and logged once.
Served with `Cache-Control: no-store` because it sets the session cookie.

### D6. Sessions keep today's token; the challenge replaces Turnstile (I7)

`session.ts` is reused: the cookie, HMAC, ttl and maxAge are unchanged. `turnstile` is replaced by
`challenge: { public, verify(token, req) }`; the browser sends the token on the manifest `GET` in a header named for
the library, not a vendor. In production a missing secret throws at start-up; in development a random key is used
and logged. Only `createWebMCPAgentServer` enforces this; the old handlers keep today's behaviour until phase 3
removes them.

### D7. Limits as one store call per limit

Each limit is `store.hit(key, limit, windowMs)` with key `<limit>:<visitor|session|site>`; the visitor is the first
`X-Forwarded-For` address or the socket address (today's `clientIp`). Fixed windows. The default store is an
in-memory map with expiry, per process. A store error is logged once and the request is served (today's
`failOpen: true`). Rejected: shipping store adapters (vendor names, A7).

### D8. Agents keep their `WebTool` objects (I9)

`defineWebAgent` stores the given list as is (frozen). The server derives the allowlist per agent from its list: a
`WebTool` object pins description and schema, a string id allows the page's own (capped by `chatRequestSchema`), and
a string that matches a server tool resolves to it. With no agents, every page tool is allowed and development logs
`[webmcp-agents] No agents registered: the model can use every page tool.` (R-AGENT-5). `defineWebAgent` gains
`ui?: string[]` (R-UI-8) and its `model` becomes a server model name (D20).

### D9. Server tools run beside skill tools

`defineServerTool` returns a frozen object (`kind: "server-tool"`). The chat core passes server tools in
`serverTools` next to the skill tools, so the step rule and the `maxSteps` accounting already in `web-agent.ts` apply
unchanged. Input is validated with the tool's `inputSchema` (zod) before `execute`. Tool ids are checked for
collisions with each other and with `SERVER_TOOL_NAMES` at start-up.

### D10. Sealed results (R-STOOL-5, R-STOOL-9)

`sealed = "v1." + base64url(iv) + "." + base64url(AES-GCM(key, JSON(output), aad))`, with
`key = HKDF(session secret, "webmcp-agents/sealed/v1")` (WebCrypto, so it runs on every runtime) and
`aad = sessionId + callId + toolId`. GCM's tag is the signature: an edited copy fails to open (400). A copy that
opens under no key, or whose `aad` names another session, becomes "the result is no longer available" for the
model, mirroring a removed skill. Opening happens where `rehydrateSkillCalls` already rewrites history before the
model call. Rejected: a server-side store (the server keeps no conversation) and signing without encrypting (the
visitor could still read `costPrice`).

### D11. Where a tool ran is on the wire

Server-run tool parts are emitted with the AI SDK UI stream's `providerExecuted: true`; the chat maps that to
`runsOn: "server"`, everything else to `"page"`. Run events (`onAgentRun`), the devtools log and the `execute_tool`
span carry it. The server emits its own `execute_tool` span for a server tool under the step's span, so one trace
holds both sides. Shipped in phase 1 with server tools (proposal edit 7).

### D12. Server-tool confirmation goes through the chat-answered path (I10)

A `confirm: true` tool is registered with the model without an `execute`, so the AI SDK ends the step at the call
(as for a page tool). The server attaches the sealed input to the call. The chat parks it as `askConfirmation` in
`awaiting-answer` (`session/chat-tools.ts`); only a trusted click on the card's native Confirm button (R-PRIM-4)
answers it. The next request carries the approval; the server opens the sealed input, runs `execute` with it, and
continues the step. Decline answers the model as a page tool's decline does. Voice never confirms (R-VOICE-5).
Rejected: core's confirm gate (it needs a page control).

### D13. Voice features reuse today's handlers behind the router

`voice.transcription` and `voice.speech` take `true` or their existing options; `voice.realtime` takes
`{ provider, model }` plus the existing bounds. The realtime route gives the session only the tools of the requesting
agent (R-VOICE-8). In the browser, the chat loads the realtime engine and the provider's package when voice mode
starts, by a literal `import()` per known provider (bundlers need literals), and names the package when it is missing
(R1). One realtime model per server (R2).

### D14. The Vite plugin runs the entry through Vite's SSR loader (I6)

`webMCPAgents({ entry })` loads `entry` with `server.ssrLoadModule` on each request, so edits reload with Vite's own
module graph, and serves it through the Node bridge (D16). Its mount path comes from the entry's location under
`api/` (`api/agents/[...path].ts` → `/api/agents`), else `/api/agents`; `entry` stays its only option. The existing
`VITE_*` secret guard moves with it. The proxy recipe (option B) is a docs page (N3).

### D15. `before` replaces `beforeModel` and `beforeProvider` (Q4)

Called with `(req, { feature, session })` at the points where the two hooks are called today. The old handlers keep
their hook names until phase 3 removes them.

### D16. `toNodeHandler` wraps the Vite Node bridge

`node-bridge.ts` moves to a shared module used by both the plugin and `toNodeHandler`. A body already parsed by a
framework (`req.body` set) is re-serialized instead of read from the stream. Responses are written chunk by chunk.

### D17. The client reads the manifest once and derives every URL (R-MAN-2, R-MAN-4)

The provider fetches `GET {endpoint}` once per mount (and again when a `POST` answers `401 session_required`), and
puts the manifest in its context. The chat adapter, transcriber, speaker, realtime engine and the relay read
`{endpoint}/<feature>` from there. The challenge prop runs before that `GET` when the manifest of a previous load or a
`401` says a challenge is required.

### D18. Phase 1 bridge for today's adapter (I5)

Phase 1 changes `createCloudAdapter` in a way that breaks nothing: when its `api` URL's last segment is `chat` and a
`GET` on it answers 405, it reads the session from the parent path's manifest. No route on the new server exists only
for old clients.

### D19. Typed model names through `Register` (L3)

`AgentChat`'s `model` type is `RegisteredModels | RegisteredModels[]`, where `RegisteredModels` is
`keyof Register["server"]["~models"]` when `Register` is augmented, else `string`. `createWebMCPAgentServer` is
generic over its `models` and exposes them on a type-only `~models` property. Type-only import, so no server code
reaches the browser.

### D20. An agent's `model` names a server model (I12)

The plan says the server alone defines models (A11) but did not say what becomes of `defineWebAgent({ model })`,
which today takes a provider id. It becomes a server model name, checked at start-up (R-AGENT-8). Phase 2 accepts a
provider id with a development warning; phase 3 takes names only.

### D21. A self-hiding declarative form stays registered without `useToolAnswer` (C1)

The provider's declarative-form registration goes through the same `deferRelease` + `CallTracker` path `useWebTool`
uses, so a form removed by its own submit stays registered until its call answers. That hold is the polyfill's:
Chrome's native WebMCP registers a declarative form itself, so nothing in the library can hold it there (found in
phase 2). `useToolAnswer` therefore stays, working and without a warning, as a Reference export for native Chrome;
only its old name `useAnswerGrace` warns in phase 2 and is hidden in phase 3.

### D21b. The devtools' event client is a dependency, not a peer (found in phase 3)

`@tanstack/devtools-event-client` (about 70 KB unminified, only in `client/devtools`) stays a regular dependency of
`client`. The provider loads the devtools in development by default, so as an optional peer every app would have to
install it or lose the panel. R-PKG-6 says so.

### D22. Export tiers are enforced by the entries themselves

Main and Reference are what an entry's `index.ts` exports; Reference exports carry `@remarks Reference` in TSDoc and
their docs page says so. Hidden is "not exported". `knip` keeps the entries honest (an internal file with an unused
export fails).

### D23. One mapping file drives the codemod and the migration table (O6)

`scripts/migration/map.json` lists every old entry and export with its new entry and name, or "removed" with what
replaces it. The docs' migration table is generated from it (like the token table), and the codemod is a
dependency-free Node script exposed as a `bin` of `@webmcp-agents/core` that rewrites import specifiers and renamed
identifiers from the same file and lists what it cannot rewrite. Rejected: a fourth package (A1 says three).

### D25. Phase 1 keeps the examples' bot challenge working

Three examples send a Turnstile token today (`turnstileHeaders` in their root components), and the provider's
`challenge` only arrives in phase 2. In phase 1, `turnstileHeaders` also sends its token under the library's own
challenge header, and each example's server file passes `session.challenge` with a `verify` that calls Cloudflare
(app code, so no vendor name enters the packages). Phase 2 moves the examples to the provider's `challenge`; phase 3
removes `turnstileHeaders`. Rejected: dropping the challenge from the examples in phase 1 (a deployed example would
lose its bot protection between phases).

### D24. Each phase is a checkpoint on one branch (proposal, R-PKG-8)

Each phase starts from the previous one's green state, uses only what earlier phases added, and ends with
`pnpm check` and `pnpm e2e` passing locally and a commit. No task in a phase waits on a later phase or on CI. One pull
request is opened when phase 3 is complete; if CI must be green before the last steps (for example to see e2e on CI),
it is opened as a draft at the start of phase 3 and marked ready at the end.

## What each phase ships

| Phase | Adds | Keeps working | Removes |
| --- | --- | --- | --- |
| 1 | In existing packages: `createWebMCPAgentServer`, `defineServerTool`, `toNodeHandler`, `LimitStore` (`@webmcp-agents/chat/server`), `webMCPAgents` (`@webmcp-agents/chat/vite`); manifest, sessions, challenge (server side), limits; agent `ui` and pinned objects; server tools with sealed results, confirmation, labelled display and `runsOn`; the telemetry option and relay route; the D18 adapter bridge. Examples move to the new server. | Every existing API, including `createChatHandler`, `webAgentsChatDev`, `createCloudAdapter`, Turnstile | `packages/vercel-api` (private, never published; its last users move in this phase) |
| 2 | Provider `endpoint`, `challenge`, manifest; `useWebAgents` merge; `model`, `llm`, `createLocalLLM`, `Register`; voice from the manifest; hooks take `chat`; controls with download cards; quote controls; devtools options on the provider; declarative-form hold | Every replaced prop, hook and component, with a one-time development warning | Nothing |
| 3 | `core` / `client` / `server` with the entries of R-PKG-13 to R-PKG-16; renames; codemod and migration table | — | Everything R-PKG-18 to R-PKG-22 lists; the nine old packages; ElevenLabs code (to the Next.js example) |

## Where the change departs from the source plan

| # | Plan text | This change |
| --- | --- | --- |
| I1 | P24's `server` table omits `defineServerTool` and `LimitStore` | Both are Main in `server` (R-PKG-16) |
| I2 | P24 lists `toNodeHandler` as Reference; P1 and A15 use it as the way to mount | Main (R-PKG-16) |
| I3 | P24's `client/ui` omits `catalog`, `createChatCatalog` that P19 keeps | Kept (R-PKG-14) |
| I4 | P24's `client/chat` omits `en` and the locales that P16 keeps | Kept (R-PKG-14) |
| I5 | P25 points today's adapter at `/api/agents/chat`, which needs a `GET` there | No route for old clients; the adapter reads the parent manifest (D18) |
| I6 | A9: the Vite plugin "takes no options of its own"; P6: `webMCPAgents({ entry })` | `entry` is its only option (D14) |
| I7 | P3: the secret is required in production; today it falls back to a random key | Startup error in production, random key in development (D6) |
| I8 | P1 calls the export "a fetch handler" and also uses `agents.fetch` and named methods | `{ fetch, GET, POST, OPTIONS }` (D1) |
| I9 | P0a: the server uses a `defineWebTool` object's own description; agents keep only ids today | Agents keep the objects (D8) |
| I10 | P0b: `confirm` uses `askConfirmation`; core's gate needs a page control | Chat-answered path (D12) |
| I11 | P1 keeps the four handlers as Reference; Q3 lets platforms mount them per feature | Hidden in phase 3 (R-PKG-18); per-feature mounting is dropped |
| I12 | A11 leaves an agent's own `model` undefined | A server model name (D20) |
| Tiers | P2, P4, P8, P12, P18, C1, C3 mark some APIs Reference | Reference holds only building blocks; an API a newer one replaced is Hidden: guard functions (no `server/guards`), model and key helpers, `createServerAdapter`, `createRealtimeVoice`, `useToolAnswer`, `useAnswerGrace`, `useAgentSession`, per-engine `endpoint` options (R-PKG-17, R-PKG-18) |
| P22 | P24's `client/telemetry` omits `consoleExporter`, which P22 keeps | Kept (R-PKG-15) |
| UI | P0a makes `tools` the only list; catalog components would have to be repeated in every agent | Chat `ui` allows them for every agent; agent `ui` narrows (R-UI-8) |
| Agents | P0a does not say what happens with no agents | Every page tool, as today, with a development log (R-AGENT-5) |
| Results | P0b does not say what the browser stores for a server tool's result | Sealed `{ sealed, display }` (R-STOOL-5) |
| Phase 1 | P25 puts the both-sides display in phase 2 | Phase 1, with server tools (R-PKG-10) |
| Lint | — | No new provider-SDK rule; existing rules re-pointed plus `client` ↔ `server` (proposal Impact) |

## Decided questions

All of the plan's open questions are decided: L3 typed names now (D19); R1 realtime provider packages as optional
peers (D13); R2 one realtime model; N3 plugin plus proxy recipe; T1 list only; S1 skipped on-device with a console
message; L2 `createLocalLLM`; N1 `createWebMCPAgentServer`; N2 `webMCPAgents`; Q3 one route (per-feature mounting
dropped, I11); Q4 one `before` hook; Q5 public manifest, model names opt-out; Q7 ElevenLabs out to the Next.js
example; O1 three testing entries; O2 headless `client` root; O3 `client/ui` is the generative-UI catalog; O6 codemod
and migration table in phase 3; C1 kept as Reference for native Chrome and C3 hidden (D21); C2 `client/react` re-exports `defineWebTool` and
`WebToolError`; C5 unchanged until the prefix rule.

## Open Questions

- V1: phase 3's version, 0.9.0 or 1.0.0. It changes no spec, approach or task: task 3.13 writes the changeset with
  whichever is chosen.

## Risks / Trade-offs

- [The `client` package carries many optional peers; a wrong peer setup breaks installs] → each heavy dependency is
  loaded by literal `import()` inside the entry that needs it; `check-exports` (publint, are-the-types-wrong) and a
  consumer check install `client` with no optional peer and build a server-model chat.
- [One version for everything in a package] → accepted (P24's known cost); the fixed group already versions together.
- [Sealed results grow the conversation the browser sends back] → only server tool outputs are sealed; the request
  size cap (`chatRequestSchema`) is raised by the sealed overhead only, measured in task 1.9.
- [Session secret rotation makes old sealed results unreadable] → they reach the model as "no longer available"
  (R-STOOL-9), never as an error.
- [A mount path ending in a feature name confuses routing (D2)] → documented; the server logs a warning at the first
  `GET` whose path ends in a feature name.
- [Framework recipes (RelKit, NestJS, Fastify) are written from their docs] → each recipe is a type-checked file;
  Express, Fastify and a fetch runtime also get a small runtime test through `toNodeHandler` / `fetch`.
- [Phase 3 touches every import in the repository at once] → the codemod is run on the repository itself first, so
  it is tested on four apps, the registry and the docs examples before users see it.

## Migration Plan

Phases 1 and 2 need no migration. Phase 3 ships the codemod and the generated migration table (D23); the release
notes link both. Rollback: each phase is a commit checkpoint on the branch, so the branch can be cut back to the end
of phase 1 or 2 and released from there if phase 3 must wait.

## Coverage matrix

Every plan point, agreed decision and "Changes" row, and where it lands. Tasks are numbered as in `tasks.md`.

### Points and decisions

| Plan | Lands in | Tasks |
| --- | --- | --- |
| A1 three packages | R-PKG-1, R-PKG-13 to R-PKG-16 | 3.1, 3.2 |
| A2 `client`, `server` depend on `core` only | R-PKG-2 | 3.8 |
| A3 shared code in `core` | R-PKG-2, R-AGENT-1 | 3.2 |
| A4 `vercel-api` deleted | R-PKG-1, R-PKG-22 | 1.18 |
| A5 `polyfill` removed | R-PKG-1 | 3.5 |
| A7 no vendor, platform, "cloud" names | R-PKG-3, R-PKG-4, R-ACC-3, R-ACC-5, R-ACC-7 | 1.5, 1.6, 3.3, 3.6 |
| A8 one call, one default export | R-SRV-1 | 1.2 |
| A9 Vite loads the same server file | R-SRV-11, R-SKILL-12 | 1.15 |
| A10 Browser / Local / Server | R-PKG-4 | 3.3 |
| A11 server alone defines models | R-CMODEL-1, R-CMODEL-2, R-AGENT-8, D20 | 1.3, 2.3 |
| A12 browser-first, server registers the same agents | R-AGENT-1, R-AGENT-3 | 1.1, 1.7 |
| A13 server-only tools | R-STOOL-1 to R-STOOL-9 | 1.8 to 1.10 |
| A14 both sides shown | R-ORIGIN-1 to R-ORIGIN-3, R-CHAT-13 | 1.11 |
| A15 any framework | R-SRV-1, R-SRV-6, R-SRV-7 | 1.14, 1.19 |
| A16 three phases | R-PKG-8, R-PKG-10 to R-PKG-12, D24 | 1.20, 2.14, 3.14 |
| P0a agents and page tools on the client | R-AGENT-1 to R-AGENT-7, R-UI-8 | 1.1, 1.7, 2.11, 3.5 |
| P0b server-only tools | R-STOOL-1 to R-STOOL-9, R-HITL-7, R-RED-10 | 1.8 to 1.10, 1.19 |
| P0c both sides shown, `runsOn` | R-ORIGIN-1 to R-ORIGIN-3, R-RUN-5, R-CHAT-13 | 1.11 |
| P1 one server, framework recipes | R-SRV-1 to R-SRV-7, R-PKG-18 | 1.2, 1.14, 1.19, 3.5 |
| P1b inside a RelKit app | R-SRV-8, R-SRV-12 | 1.19 |
| P2 limits and guards | R-ACC-4 to R-ACC-7, R-PKG-18, R-PKG-22 | 1.6, 3.5 |
| P3 sessions and challenge | R-ACC-1 to R-ACC-3, R-PKG-22 | 1.5, 2.1, 3.5 |
| P4 model and key checks | R-SRV-9, R-MODEL-9, R-PKG-18, R-PKG-20 | 1.4, 1.17, 3.5 |
| P5 telemetry option | R-SRV-10, R-EXP-8 | 1.13, 2.2 |
| P6 Vite dev | R-SRV-11, R-SRV-12, R-SKILL-12, R-MODEL-14 | 1.15, 3.5 |
| P7 one manifest | R-MAN-1 to R-MAN-3, R-CUSTOM-5 | 1.4, 2.1 |
| P8 server models, `model`, `llm` | R-CMODEL-1 to R-CMODEL-6, R-AGENT-8 | 1.3, 2.3, 2.4, 3.5 |
| P9 one path | R-MAN-4, R-EXP-8 | 2.2 |
| P10 Browser / Local / Server names | R-PKG-4, R-PKG-18 | 3.3 |
| P11 voice from the manifest | R-STT-1, R-TTS-1 | 2.5 |
| P12 realtime defined on the server | R-VOICE-1, R-VOICE-7, R-VOICE-8, R-PKG-6 | 1.12, 2.5 |
| P13 hooks take the chat | R-CUSTOM-1, R-CUSTOM-2, R-PKG-18, R-PKG-19 | 2.6 |
| P14 controls with download cards | R-CUSTOM-3, R-PKG-17, R-PKG-19, R-PKG-21 | 2.7 |
| P15 quote controls | R-CUSTOM-4, R-SEL-4, R-PKG-17, R-PKG-19, R-PKG-21 | 2.8 |
| P16 agent and session internals | R-AGENT-1, R-PKG-17, R-PKG-20 | 3.4 |
| P17 one provider hook | R-CUSTOM-5, R-PKG-18 | 2.1 |
| P18 one way to give a component a tool | R-CUSTOM-6, R-PKG-18 | 2.9 |
| P19 generative UI path | R-PKG-14, R-PKG-17 | 3.2 |
| P20 ready-made tools path | R-PKG-15, R-PKG-17, R-PKG-21 | 3.2 |
| P21 voice entry exports | R-PKG-15, R-PKG-17, R-PKG-21 | 3.4 |
| P22 telemetry path, relay found | R-EXP-8, R-PKG-15, R-PKG-17 | 2.2, 3.4 |
| P23 devtools options on the provider | R-CUSTOM-7, R-PKG-17, R-PKG-19, R-PKG-21 | 2.10 |
| P24 eleven packages become three | R-PKG-1 to R-PKG-7, R-PKG-13 to R-PKG-22, R-TEST-11 | 3.1 to 3.10 |
| P25 three phases | R-PKG-8 to R-PKG-12, D24 | every group |
| Open questions L3, R1, R2, N3, T1, S1, L2, N1, N2, Q3, Q4, Q5, Q7, O1, O2, O3, O6, C1, C2, C3, C5 | "Decided questions" above | as listed per point |
| V1 | Open Questions | 3.13 |

### "Changes" rows

| Point | Today → after | Lands in |
| --- | --- | --- |
| P0a | `allowedTools`, the server's `tools` allowlist → not needed; server `tools` means server tools | R-AGENT-4, R-STOOL-1 |
| P0a | `defineWebAgent({ tools: fn })` → list only (T1) | R-AGENT-2 |
| P0a | `agent={shopper}`, `defineWebAgent` → kept | R-AGENT-1 |
| P0b | skill-only internal `serverTools` → `defineServerTool` + server `tools` | R-STOOL-1, D9 |
| P0b | agents name server tools by id | R-STOOL-2 |
| P0b | step goes on after skill tools → same rule for every server tool, counted in `maxSteps` | R-STOOL-4 |
| P0b | `execute(input, { request, session })`, `confirm` | R-STOOL-3, R-STOOL-6 |
| P0c | run events for page tools → page and server, `runsOn` | R-ORIGIN-2, R-RUN-5 |
| P0c | server calls not shown → shown, no cursor | R-ORIGIN-1 |
| P1 | four handlers → `createWebMCPAgentServer`; the four Hidden (I11) | R-SRV-1, R-PKG-18 |
| P1 | `createVercelChatRoute` and five more → deleted | R-PKG-22, task 1.18 |
| P1 | `env`, `guard`, `observability`, `redact`, `waitUntil` per handler → given once | R-SRV-4, R-SRV-10 |
| P1 | `beforeModel`, `beforeProvider` → `before(req, { feature, session })` | R-SRV-5 |
| P1 | `createElevenLabsHandler` → leaves the package (Q7) | R-PKG-22, REMOVED R-VOICE-10 |
| P1b | one raw route per feature → one `[[...parts]]` route | R-SRV-2, R-SRV-8 |
| P1b | agents and `allowedTools` passed to each handler → shared package, registered once | R-SRV-8, R-AGENT-3 |
| P1b | agent reaches the backend only through page tools → server tools call backend functions | R-SRV-8 |
| P1b | development through the backend's dev server and a Vite proxy | R-SRV-12 |
| P2 | `originGuard`, `rateLimitGuard`, `sessionGuard`, `budgetGuard` → `limits`; the functions Hidden (no `server/guards`) | R-ACC-4, R-PKG-18 |
| P2 | `composeGuards` → `guard` option | R-ACC-6, R-PKG-18 |
| P2 | `createLimiter`, `createMemoryLimiter`, `redisCredentials`, `@upstash/*` → `LimitStore`, no database dependency | R-ACC-5, R-PKG-22 |
| P2 | `VERCEL_ENV` → not read; `NODE_ENV` | R-ACC-7 |
| P3 | session token → unchanged, on by default, documented as the main protection | R-ACC-1 |
| P3 | `session.secret` → `WEB_AGENTS_SESSION_SECRET` default, required in production | R-ACC-2 |
| P3 | `turnstileHeaders` → removed; provider `challenge` | R-ACC-3, R-PKG-22 |
| P3 | `turnstileVerify`, `session.turnstile`, `TURNSTILE_HEADER`, `TURNSTILE_VERIFY_URL` → removed; `session.challenge` | R-ACC-3, R-PKG-22 |
| P3 | `VITE_TURNSTILE_SITE_KEY` → not needed | R-ACC-3 (site key in the manifest) |
| P4 | `modelAvailability`, `voiceModelAvailability`, `checkModel`, `providersFor` → reported by the server; Hidden | R-SRV-9, R-PKG-18 |
| P4 | `PROVIDERS`, `parseModelId`, `parseVoiceModelId`, `providerOptionsFor` → Hidden | R-PKG-20 |
| P4 | `DEFAULT_MODEL`, `DEFAULT_*_MODEL` → Hidden, documented as values | R-PKG-20 |
| P5 | `defineObservability` + `observability` per handler → `telemetry` option | R-SRV-10, R-PKG-18 |
| P5 | the relay route → served by the server | R-SRV-10, R-EXP-8 |
| P6 | `webAgentsChatDev({ agents, tools, skills, … })` → `webMCPAgents({ entry })` | R-SRV-11, R-PKG-18 |
| P6 | `path`, `transcriptionPath`, `speechPath`, `realtimePath`, `elevenlabsPath`, `transcription`, `speech`, `realtime` options → gone | R-SRV-11 |
| P7 | `GET` on four endpoints → one `GET /api/agents` | R-MAN-1 |
| P7 | `manifest` on `useWebAgents()` | R-MAN-2, R-CUSTOM-5 |
| P8 | server `model` (one) → `models` by name | R-CMODEL-1 |
| P8 | `model` prop on `AgentChat`, `useAgentChat`, `useWebAgent` | R-CMODEL-2 |
| P8 | `adapter`, `adapters` → removed | R-CMODEL-6 |
| P8 | `createLocalAdapter` → `createLocalLLM` as `llm` | R-CMODEL-5, R-PKG-4 |
| P8 | local `DEFAULT_MODEL` → Hidden | R-PKG-20 |
| P8 | `createCloudAdapter` → Hidden; `createServerAdapter` Hidden too (tiers row above) | R-PKG-18 |
| P9 | `api` on the adapter, `endpoint` on each engine, the relay URL → derived from the provider's `endpoint` | R-MAN-4 |
| P9 | each `endpoint` option kept for other servers → removed in phase 3 (tiers row above) | R-MAN-4 |
| P10 | `createCloudTranscriber` → `createServerTranscriber` | R-PKG-4 |
| P10 | `createCloudSpeaker` → `createServerSpeaker` | R-PKG-4 |
| P10 | `createCloudAdapter` → `createServerAdapter`, Hidden | R-PKG-18 |
| P10 | `CloudAdapterOptions` and other `Cloud*` types → `Server*` | R-PKG-4 |
| P11 | `transcriber`, `speaker` props → optional, default to the server's when the manifest enables them | R-STT-1, R-TTS-1 |
| P12 | `voice={createRealtimeVoice({ model, endpoint })}` → nothing in the browser | R-VOICE-1 |
| P12 | `createRealtimeVoice` → Hidden (tiers row above) | R-PKG-18 |
| P12 | provider package imported by the app → loaded by the chat by name, installed by the app (R1) | R-VOICE-1, R-PKG-6 |
| P12 | `model` on the realtime handler → `voice.realtime: { provider, model }` | R-VOICE-8 |
| P13 | `useDictation`, `useVoiceMode`, `useReadAloud` take `chat` | R-CUSTOM-1 |
| P13 | `useVoiceLanguage`, `useVoiceModels`, `useVoicePrepare`, `useVoiceStatus`, `useLevelMeter` → merged | R-CUSTOM-2, R-PKG-19 |
| P13 | `useAgentSession` → Hidden (C3) | R-CUSTOM-6, R-PKG-18 |
| P14 | `DictationDownload`, `ReadAloudDownload`, `VoiceModeDownload` → merged into their controls | R-CUSTOM-3, R-PKG-19 |
| P14 | `micButtonProps`, `readAloudProps`, `voiceControlProps` → Reference, options object | R-CUSTOM-3, R-PKG-17 |
| P14 | `MicButton`, `ReadAloud`, `VoiceControl` read language and name from the controls | R-CUSTOM-3 |
| P14 | `selectedModel`, `prefersReducedMotion` → Reference | R-PKG-17 |
| P14 | `canReadAloud`, `createDictationDraft`, `languageName`, `primaryLanguage`, `spokenText`, `supportsLanguage`, `voiceErrorCode`, `READY`, `LEVEL_PROPERTY` → Hidden | R-PKG-21 |
| P15 | `QuoteButton`, `QuoteChips`, `useTextSelection` take the controls object | R-CUSTOM-4, R-SEL-4 |
| P15 | `SentQuotes` → merged into `QuoteChips` with `sent` | R-CUSTOM-4, R-PKG-19 |
| P15 | `QuoteChip`, `quoteExcerpt`, `placeQuoteButton`, `libraryUIRects`, `QUOTE_HIGHLIGHT` → Reference | R-PKG-17 |
| P15 | `DEFAULT_QUOTE_SHORTCUT`, `NO_QUOTE_ATTR` → Hidden | R-PKG-21 |
| P16 | `defineWebAgent` (three entries) → `core/agent` only | R-AGENT-1 |
| P16 | `delegateTool`, `delegateToolName`, `isDelegateTool`, `flattenWebAgents`, `selectTools`, `AGENT_ID`, `DELEGATE_PREFIX` → Hidden | R-PKG-20 |
| P16 | `sessionReducer`, `canRestoreTo`, `resumable`, `snapshotsStorageKey`, `CANCELLED`, `isCancelled`, `NAVIGATED`, `TOOL_TIMEOUT_MS`, `displayName` → Hidden | R-PKG-20 |
| P16 | `callModelContextTool`, `listToolDescriptors`, `redactToolCall`, `adapterLabel` → Reference | R-PKG-17 |
| P16 | `createTranslator`, `themeToCssVars`, `directionOf` → Reference | R-PKG-17 |
| P16 | `THEME_TOKENS`, `CHAT_PARTS`, `CHAT_ERROR_CODES`, `chatErrorCode`, `deepMerge` → Hidden | R-PKG-20 |
| P16 | `AgentChat`, `useAgentChat`, `useWebAgent`, `onAgentRun`, `defineChatTheme`, `defineChatMessages`, `en`, locales → kept | R-PKG-14 |
| P17 | `useWebAgents` gains `optional`, `enabledTools`, `manifest` | R-CUSTOM-5 |
| P17 | `useOptionalWebAgents`, `useEnabledTools` → merged | R-CUSTOM-5, R-PKG-18 |
| P17 | `WebAgentsProvider`, `useWebTool`, `useAgentEvents`, `usePathname` kept; provider gains `endpoint`, `challenge` | R-PKG-14, R-CUSTOM-5 |
| P18 | `useEnableTools`, `EnableTools` → removed | R-CUSTOM-6, R-PKG-18 |
| P18 | `useToolAnswer` → Reference; `useAnswerGrace` → Hidden (C1, D21) | R-CUSTOM-6, R-PKG-18 |
| P19 | `catalog`, `createChatCatalog`, `defineChatComponent`, `askChoice`, `askConfirmation`, `askForm`, `showCard`, `showDetails`, `showList`, `showNotice`, `showTable` → kept in `client/ui` | R-PKG-14 |
| P19 | `safeUrl`, `FORM_FIELD_TYPES`, `formFieldDefault` → Reference | R-PKG-17 |
| P20 | `getTime`, `getLocation`, `getPage`, `goTo`, `goBack`, `scrollTo`, `setTheme` → kept in `client/tools` | R-PKG-15 |
| P20 | `calendarAt`, `weekOf` → Reference; `DEFAULT_WEEK` → Hidden | R-PKG-17, R-PKG-21 |
| P21 | `createCascadeVoice`, `createBrowserTranscriber`, `createLocalTranscriber`, `createLocalSpeaker` → kept | R-PKG-15 |
| P21 | `createCloudTranscriber`, `createCloudSpeaker` → renamed | R-PKG-4 |
| P21 | `createRealtimeVoice` → Hidden | R-PKG-18 |
| P21 | `createElevenLabsVoice` → leaves the package | R-PKG-22 |
| P21 | `openMicrophone`, `createVoiceDetector`, `createPlayback`, `speakSentences`, `splitSentences` → Reference | R-PKG-17 |
| P21 | 67 audio helpers and constants → Hidden | R-PKG-21 |
| P22 | `ObserveAgents`, `observeAgents`, `withAgentSpan`, `recordAgentEvent`, `consoleExporter` → one entry | R-PKG-15 |
| P22 | 40 `ATTR_*`, `SPAN_*`, `EVENT_*`, `SCOPE_*` constants → Reference in `client/telemetry/semconv` | R-PKG-15, R-EXP-8 |
| P23 | `WebAgentsDevtools` → merged into the provider's `devtools` prop | R-CUSTOM-7, R-PKG-19 |
| P23 | `installAgentConsole` → merged into `installWebAgentsDevtools` | R-CUSTOM-7, R-PKG-19 |
| P23 | `installWebAgentsDevtools`, `webAgentsDevtoolsPlugin` → kept | R-PKG-15 |
| P23 | `createDevtoolsStore`, `SchemaForm` → Reference | R-PKG-17 |
| P23 | `useDevtoolsStore`, `bridgeStoreToEventClient`, `webAgentsEventClient`, `parseSchema`, `defaultValueFor`, `toAgentInvokeCode`, `toAgentRunCode`, `toExecuteToolCode`, `DEFAULT_SETTINGS` → Hidden | R-PKG-21 |
| P24 | `react` → `client/react`; `chat` → `client/chat` + `client`; `chat/agent` → `core/agent`; `chat/server` → `server` (no `server/guards`); `chat/ui` → `client/ui`; `chat/vite` → `server/vite`; `tools` → `client/tools`; `voice` → `client/voice`; `local-agent` → `client/local`; `telemetry` → `client/telemetry` + server option; `devtools` → `client/devtools`; `testing` → three entries; `polyfill` → removed; `vercel-api` → deleted | R-PKG-1, R-TEST-11 |
| P24 | known costs: optional peers, one version per package, codemod | R-PKG-6, Risks, R-PKG-9 |
| P25 | phase 1: server, manifest, sessions, `defineServerTool`, `toNodeHandler` (+ labelled display, proposal edit 7) | R-PKG-10 |
| P25 | phase 2: `model`, `llm`, voice from the manifest; old props warn | R-PKG-11 |
| P25 | phase 3: three packages and renames, with a codemod | R-PKG-12, R-PKG-9 |
