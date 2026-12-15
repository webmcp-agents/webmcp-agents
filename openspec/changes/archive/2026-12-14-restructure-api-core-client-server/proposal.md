# Proposal

Plan: the webmcp-agents API plan ("webmcp-agents: API plan", draft of 2026-12-14), points 0a to 25, A1 to A16

Target release: three phases (point 25) on one branch, one pull request: phases 1 and 2 break nothing, phase 3 is
the breaking release, and its version, 0.9.0 or 1.0.0, is open (V1) · Plan baseline:
`main` at `6f49309` (v0.7.1) · Repo baseline: `main` at `a173525` (v0.8.0; the only commit since `6f49309` is the
version bump `0e3e295`, so every "Before" in the plan still holds)

Dec 14, 2026 · @Mustafa Elsayed

## Why

A developer today has to know eleven package names, write one server route per feature with the same options passed
into each, keep a second tool list (`allowedTools`) in step with the agents by hand, and copy a private,
Vercel-and-Upstash-specific helper (`@webmcp-agents/vercel-api`) that looks like the official API because every
example uses it. Agents can only call page tools, so business logic that must stay private has no way in, and the
browser names provider details (realtime models, endpoints, Turnstile site keys) that belong to the server.

The library is browser-first: agents act on the page, visibly, through page tools. This change keeps that and makes
the rest follow from two questions a developer can answer at once: does this code run in the browser or on the
server, and which object owns it (agents and page tools on the client; models, keys, limits and server tools on the
server).

## What Changes

Grouped as the plan groups them. Each item names its plan point; `design.md` has the point-by-point coverage table.

Who owns what (0a, 0b, 0c, A3, A11 to A14):

- Agents (`defineWebAgent`) and page tools are written on the client. An agent's `tools` is a list only (page tool
  objects, page tool ids, server tool ids); the server registers the same agent objects as the trusted copy of
  their instructions, and the allowed page tools are the agents' tools. With no agents registered, the model gets
  every page tool the page offers (today's `createChatHandler` default), and development logs
  `[webmcp-agents] No agents registered: the model can use every page tool.` **BREAKING** (phase 3): the
  filter-function form of `tools` and the server's `tools` allowlist (`allowedTools`) go (T1).
- New `defineServerTool`: tools that run on the server, registered with `tools` on the server, named by id in an
  agent. `execute(input, { request, session })`, optional `confirm: true` (the chat asks first). Their steps follow
  the rule skill tools already follow and count against `maxSteps`. Skipped, with a console message, on-device (S1).
  A server tool's result stays sealed in the browser: the server keeps no conversation, and the browser stores it and
  sends it back each request, so a raw result stored there could be read and edited by the visitor before the next
  request. Following the skills precedent (R-SKILL-4: the browser holds a skill's name, never its text),
  `defineServerTool` gains an optional `display(output) => string`, and the browser receives only
  `{ sealed, display }`: the result encrypted and signed with the session secret (no server-side store). The server
  opens it on the next request; an edited copy fails. Without `display`, the chat shows "✓ done".

  ```ts
  export const checkStock = defineServerTool({
    id: "check_stock",
    inputSchema: z.object({ slug: z.string() }),
    execute: async ({ slug }) => ({ slug, inStock: await db.stock(slug), costPrice: await db.cost(slug) }),
    display: (out) => `${out.inStock} in stock`,
  });
  ```

  ```json
  { "type": "tool-check_stock", "state": "output-available",
    "output": { "sealed": "v1.9f2c…", "display": "12 in stock" } }
  ```

  The chat's server line (`⚙ check_stock · server  ✓ 12 in stock`) comes from `display`.
- The chat shows every tool call with where it ran (`page` or `server`); the cursor moves only for page tools. Run
  events gain `runsOn`, and devtools and telemetry receive the same events.

Server (1, 1b, 2 to 7, A4, A8, A9, A15):

- New `createWebMCPAgentServer({ … })`: one call, one default export, a standard fetch handler that also carries
  `GET` / `POST` / `OPTIONS` for Next.js-style route files, serving every feature under one path (`/api/agents`:
  manifest, `/chat`, `/transcribe`, `/speech`, `/realtime`, `/telemetry`), as one catch-all route with sub-paths
  (Q3). Shared options (`env`, `guard`, `redact`, `waitUntil`, telemetry) are given once; `beforeModel` and
  `beforeProvider` become one `before(req, { feature, session })` hook (Q4). A feature left out is off. It returns
  `{ fetch, GET, POST, OPTIONS }`. **BREAKING** (phase 3): `createChatHandler`, `createTranscriptionHandler`,
  `createSpeechHandler`, `createRealtimeHandler` and the per-feature routes stop being exported (no Reference copy is
  kept for old code).
- New `toNodeHandler` for Node-style frameworks (Express, NestJS, Fastify), built on the existing Vite Node bridge.
  Docs recipes for Express, NestJS, Fastify, RelKit raw routes (and a whole RelKit app, 1b), React Router, Next.js,
  Hono, Bun, Deno and edge runtimes.
- Limits and guards become options: `limits: { origin, perMinute, perDay, perSession, daily, store }` with a
  one-method `LimitStore` the app writes against its own database (default in memory); `guard` for anything else.
  The guard functions are not exported (Reference holds only building blocks). No Upstash, no `VERCEL_ENV`.
- Sessions: the signed httpOnly session token is on by default and documented as the main protection. An optional,
  vendor-free `session.challenge: { public, verify }` on the server and a `challenge` prop on the provider replace
  the built-in Turnstile. **BREAKING** (phase 3): `turnstileHeaders`, `turnstileVerify`, `session.turnstile`,
  `TURNSTILE_HEADER`, `TURNSTILE_VERIFY_URL` are removed.
- The server reports a missing model key in its log and in the manifest; one `onSecret` hook lets a framework taint
  key values (React's `taintUniqueValue`). Model and key helpers are hidden; the server reports what they reported.
- Telemetry is one `telemetry` option; the browser relay is served at `/api/agents/telemetry`.
- Vite development: a plugin `webMCPAgents({ entry })` in `server/vite` runs the same server file inside `vite dev`
  (option A, N3); a proxy recipe is documented for apps that run the server themselves.
- One manifest at `GET /api/agents` replaces the four per-feature `GET` probes; the browser reads it once and
  exposes it as `useWebAgents().manifest`. The manifest is public and lists model names; an option leaves them out
  (Q5).
- `@webmcp-agents/vercel-api` is deleted (A4); `createElevenLabsHandler`, `createElevenLabsVoice` and
  `setupElevenLabsAgent` leave the packages and become app code in the Next.js example (Q7).

Chat (8 to 16):

- Models are defined only on the server, under names (`models: { fast: { provider, model } }`, the first is the
  default). The chat picks one by name (`model="smart"`, or a list for a switcher). `llm` is only for an on-device
  model (`createLocalLLM`, L2). A misspelt name is caught at type-check (opt-in `Register`, L3), at page load, and by
  the server (`400 model_not_allowed`). **BREAKING** (phase 3): `adapter` / `adapters` props are removed.
- The provider's `endpoint` (default `/api/agents`) is the one place the client learns where the server is; every
  engine and the relay derive their URL from it (their own `endpoint` options go in phase 3).
- Names say where code runs: `createCloud*` become `createServer*`, `Cloud*` types become `Server*` (A10).
- Transcription, speech and realtime voice turn on from the manifest with no browser code; realtime voice is
  configured on the server only and the chat loads the provider package by the name in the manifest (R1, R2).
- Hooks for a custom chat take the `chat` object; voice controls carry their own download card; quote chips take the
  quoting controls; agent and session internals leave the public API, `useAgentSession`, `useToolAnswer` and
  `useAnswerGrace` included (a declarative form that hides itself stays registered until its call answers without
  them). An agent's own `model` names one of the server's models.

Other client entries (17 to 23): `useWebAgents` absorbs `useOptionalWebAgents` and `useEnabledTools`;
`useEnableTools` / `EnableTools` are removed in favour of `useWebTool` in the component; generative UI, ready-made
tools, voice, telemetry and devtools move under `client/*` with every accidental export hidden (67 voice helpers,
40 telemetry constants to a `semconv` entry); devtools options go through the provider's existing `devtools` prop.

Packages (24, A1, A2, A5, A7): eleven packages become three, `@webmcp-agents/core`, `@webmcp-agents/client`,
`@webmcp-agents/server`, named for where the code runs. `client` and `server` each depend on `core` and never on each
other; shared code (agent definitions, model id types, shared schemas) lives in `core`. No package, entry, export or
option key names a vendor, a hosting platform or "cloud". **BREAKING** (phase 3): every import path changes, with a
codemod and a migration table (O6).

Delivery (25, A16): phase 1 adds the new server beside the old handlers and breaks nothing; it ships
`defineServerTool` together with the chat's labelled `page` / `server` display and `runsOn` on run events (0c, A14),
so server tools never ship without their label. Phase 2 adds the new chat props (`model`, `llm`, voice from the
manifest), with the old ones still working and warning in development. Phase 3 is the breaking release (renames, the
three-package merge, removals) with a codemod; its version, 0.9.0 or 1.0.0, is open (V1).

### Out of scope

| Not in this change | Why |
| --- | --- |
| A client plugin model (A6) and a shared agent config file (`defineAgentConfig`) | Withdrawn and rejected in the plan. Neither appears in any artifact. |
| The naming prefix rule (`WebAgents*`, `WebAgent*`, `Agent*`) and so the final name of `useWebAgents` (C5) | Listed as "not covered yet" in the plan. The current name is kept until it is decided. |
| CI dependency rules beyond "`client` and `server` never import each other" | "Not covered yet" in the plan. |
| A docs restructure (navigation, page order) | "Not covered yet". Pages are updated for the APIs they document, in place. |
| A NestJS module (`AgentsModule.forRoot`) | The plan defers it until Nest users ask for dependency injection. |
| Several realtime models per server (R2) | One realtime model per server until someone needs more. |
| Calling server tools from an on-device model | Decided as later (S1). |
| Running `pnpm release` | The phases land on one branch, each leaving `pnpm check` green; one pull request with a changeset is opened when the change is complete (or at the start of phase 3, as a draft, if CI must be green before the last steps); the maintainer releases. |

### Open questions

| # | Question |
| --- | --- |
| V1 | Phase 3's version: 0.9.0 or 1.0.0. |

## Capabilities

### New Capabilities

- `agent-server`: the one server (`createWebMCPAgentServer`): its shape, routes, mounting in any framework
  (`toNodeHandler`), shared options, the `before` hook, missing-key reporting and `onSecret`, the `telemetry` option,
  and running it inside `vite dev`.
- `agent-server-manifest`: the `GET` manifest the server serves and the client reads once, and how the client
  derives every URL from one `endpoint`.
- `agent-server-access`: sessions on by default, the optional vendor-free challenge, origin and rate limits, the
  daily budget, `LimitStore`, and `guard`.
- `agent-definition`: who owns agents and page tools: `defineWebAgent` in `core/agent`, a list-only `tools`, the
  server registering the same objects as the trusted copy, the allowlist derived from the agents, and with no agents
  registered, every page tool the page offers (today's default) with a development log saying so.
- `server-tools`: `defineServerTool`, its context, confirmation, step accounting, privacy of its code, results
  sealed in the browser (`{ sealed, display }`, opened by the server on the next request), and the on-device
  behaviour.
- `tool-call-origin`: every tool call shown and reported with where it ran; the cursor only for page tools.
- `chat-model-selection`: server-defined named models, the `model` and `llm` props, typed names, and the three
  checks that keep a misspelt name from failing quietly.
- `custom-chat-api`: what a custom chat or component builds on: hooks that take `chat`, controls with their own
  download card, quote controls, one provider-reading hook, one way to give a component a tool, devtools options on
  the provider.
- `package-layout`: the three packages and their entries, the dependency direction, vendor-free naming, the
  Browser / Local / Server naming rule, the Main / Reference / Hidden export tiers, the delivery phases and the codemod.

### Modified Capabilities

- `speech-to-text`: R-STT-1 dictation is also offered when the manifest says the server transcribes.
- `text-to-speech`: R-TTS-1 read-aloud is also offered when the manifest says the server speaks.
- `realtime-voice`: R-VOICE-1 voice mode is also offered when the manifest says realtime is on; R-VOICE-7 a cascade
  turn on a server model applies the agent's tools, not an allowlist; R-VOICE-8 the
  session's tools come from the registered agents, not an allowlist; R-VOICE-10 (ElevenLabs Agents engine) is
  removed from the packages.
- `agent-skills`: R-SKILL-12 development runs the same server file as production, so it cannot differ.
- `chat-ui-catalog`: R-UI-8 chat UI components are allowed by `ui`, not by the agent's `tools`: whatever is passed
  to the chat's `ui` is allowed for every agent, and an agent may narrow it with an optional `ui: [...]`.

  ```tsx
  export const shopper = defineWebAgent({
    id: "shopper",
    tools: [tools.openProduct, "add_to_cart"],
    ui: ["ask_choice"],          // optional
  });
  <AgentChat agent={shopper} ui={[askChoice, showCard]} />
  ```
- `model-providers`: R-MODEL-9 key tainting goes through the server's `onSecret` hook; R-MODEL-12 completion of model
  ids moves to the server's `models` entries; R-MODEL-14 the Vite start-up warning comes from the `webMCPAgents` plugin.
- `telemetry-exporters`: a new requirement that the relay is served by the agent server and found by the browser
  without configuration.
- `testing-kit`: R-TEST-1 and R-TEST-7 the kit is three testing entries (`core/testing`, `client/testing`,
  `server/testing`) and no runtime entry imports one; R-TEST-11 (new) says what each entry holds.
- `human-in-the-loop`: `confirm: true` on server tools (the server stops, the chat asks, the next request runs the
  tool; only the person's own click confirms).
- `agent-run-telemetry`: run events gain `runsOn`; step requests move to `/api/agents/chat`; old and new chats keep
  working together through phases 1 and 2.
- `chat-customization` (R-CHAT-13): server tool calls appear in the chat's list of steps.
- `text-selection` (R-SEL-4): `QuoteChips quoting={…}`; `SentQuotes` merges into `QuoteChips` with `sent`.
- `data-redaction`: server tool inputs and results are new sinks (chat, devtools, telemetry); the redactor applies
  to them.
- `repo-tooling`: `knip.json` and `konsistent.json` for three packages.

## Impact

- `packages/chat/src/server/**`: new `createWebMCPAgentServer`, router, manifest, `defineServerTool`, `limits`,
  `challenge`, `onSecret`, `toNodeHandler`; `handler.ts`, `web-agent.ts` (server tools beyond skills),
  `allowlist.ts` (from agents), `session.ts` (challenge in place of Turnstile), the five `GET` branches.
- `packages/chat/src/{agent.ts,session,adapter,hooks,components,voice,selection}`, `packages/react`,
  `packages/voice`, `packages/local-agent`, `packages/telemetry`, `packages/devtools`, `packages/tools`,
  `packages/testing`: moved into `core` / `client` / `server` in phase 3; props and hooks change in phase 2.
- Deleted: `packages/vercel-api`, `packages/polyfill`, `packages/chat/src/server/turnstile.ts`,
  `elevenlabs-handler.ts`, `elevenlabs-setup.ts`, `packages/voice/src/elevenlabs`.
- Every example (`examples/*`), `registry/default/**` and its copies in `examples/nextjs/components/web-agents/`,
  `apps/docs` (consumes the packages), `docs/**` reference and build pages, `docs/_examples/**`, `capture/`.
- Tooling: `knip.json`, `konsistent.json`, `biome.json` (the existing `noRestrictedImports` rules re-pointed to the
  new packages: OpenTelemetry may be imported only by `client/telemetry` and `server`, and runtime code never imports
  a testing entry; plus the new `client` ↔ `server` rule; no new provider-SDK rule), `turbo.json`,
  `scripts/release.mjs` (three packages in the fixed group), size budgets.
- Dependencies: `@upstash/*` leaves the repository; `client` carries React, Transformers.js, `onnxruntime-web`, the
  realtime provider packages and the devtools as optional peers.
- Users of 0.7.x / 0.8.x: every import path changes in phase 3; a codemod and a migration table ship with it.
