# agent-server Specification

## Purpose
One server for everything a page's agents need from the backend: model calls, transcription, speech, realtime
voice credentials, the telemetry relay and server tools, created by one call and mounted in any framework.

## Requirements

### Requirement: R-SRV-1 One call, one export

`createWebMCPAgentServer(options)` SHALL return one object with a `fetch(request)` method and `GET`, `POST` and
`OPTIONS` handlers, so the same value serves as a module's default export, as named method exports of a route file,
and as a handler passed to a framework.

#### Scenario: A fetch runtime

- **WHEN** a Hono, Bun, Deno or edge app does `export default createWebMCPAgentServer({ agents: [shopper] })`
- **THEN** the runtime serves every route of the server through its `fetch`

#### Scenario: Next.js

- **WHEN** a route file does `export const { GET, POST, OPTIONS } = createWebMCPAgentServer({ … })`
- **THEN** each method is served, with the same behaviour as `fetch`

#### Scenario: Handing the request over

- **WHEN** a React Router loader and action, or a RelKit raw route, return `agents.fetch(request)`
- **THEN** the response is the one the server builds, streamed as it is produced

### Requirement: R-SRV-2 Every feature is under one path

The server SHALL answer the manifest on `GET` at its base path and each feature on `POST` at a sub-path: `/chat`,
`/transcribe`, `/speech`, `/realtime`, `/telemetry`. Routes SHALL be matched by their last segment, so the server can
be mounted under any path; an unknown sub-path SHALL answer 404 and a method a route does not take SHALL answer 405.

#### Scenario: The default mount

- **WHEN** the server is mounted at `/api/agents`
- **THEN** `GET /api/agents` returns the manifest and `POST /api/agents/chat` runs a model step

#### Scenario: Another mount

- **WHEN** the same server is mounted at `/assistant/v2`
- **THEN** `POST /assistant/v2/speech` is the speech route, with no option changed

#### Scenario: An optional catch-all

- **WHEN** a RelKit app mounts it at `src/routes/api/agents/[[...parts]]/route.ts`
- **THEN** both `/api/agents` (the manifest) and `/api/agents/chat` reach the server

#### Scenario: A wrong method

- **WHEN** a page sends `GET /api/agents/chat`
- **THEN** the answer is 405 and no model is called

### Requirement: R-SRV-3 A feature left out is off

A feature SHALL be served only when its options are given: chat when `agents` or `models` is set, transcription,
speech and realtime under `voice`, the relay under `telemetry`. A request to a feature that is off SHALL answer 404,
and the manifest SHALL report it disabled.

#### Scenario: No voice

- **WHEN** the server has no `voice` option and a page posts to `/transcribe`
- **THEN** the answer is 404, no provider is called, and the manifest's `transcription.enabled` is `false`

#### Scenario: Speech only

- **WHEN** `voice: { speech: true }` is set
- **THEN** `/speech` is served and `/transcribe` and `/realtime` answer 404

### Requirement: R-SRV-4 Shared options are given once

`env`, `guard`, `redact`, `waitUntil` and `telemetry` SHALL be options of the server, applied to every route. No
option SHALL be repeated per feature.

#### Scenario: One guard for every route

- **WHEN** the server's `guard` returns a 403 for a request
- **THEN** chat, transcription, speech, realtime and the relay all answer that 403 for it

#### Scenario: One redactor

- **WHEN** `redact` adds a sensitive key
- **THEN** the server's logs, refusals and spans for every feature follow it

### Requirement: R-SRV-5 One hook before a model or provider call

`before(req, { feature, session })` SHALL run before each model call and each speech, transcription or realtime
provider call, with `feature` naming the route. A `Response` it returns SHALL be sent instead of the call. It
replaces `beforeModel` and `beforeProvider` (Q4).

#### Scenario: A per-feature budget

- **WHEN** `before` returns a 429 when `feature` is `"speech"` and the day's speech budget is spent
- **THEN** read-aloud is refused with that response, and chat is unaffected

#### Scenario: Nothing returned

- **WHEN** `before` returns `undefined`
- **THEN** the call goes ahead

### Requirement: R-SRV-6 Node-style frameworks mount it with one adapter

`toNodeHandler(server)` SHALL return a Node `(req, res)` handler that serves every route, streams responses as they
are produced, and accepts a request whose body a framework has already parsed. It SHALL reuse the Node bridge the
Vite plugin uses.

#### Scenario: Express

- **WHEN** an app does `app.all("/api/agents/*", toNodeHandler(agents))`
- **THEN** the chat works through Express, and a reply streams to the page chunk by chunk

#### Scenario: Fastify

- **WHEN** a Fastify route calls `reply.hijack()` and then `toNodeHandler(agents)(req.raw, reply.raw)`
- **THEN** the server writes the response and Fastify does not write a second one

#### Scenario: NestJS

- **WHEN** a Nest module applies `toNodeHandler(agents)` as middleware for `api/agents`
- **THEN** every route of the server is served under that path

#### Scenario: A parsed body

- **WHEN** a JSON body parser ran before the handler
- **THEN** the server reads the parsed body and answers as it would to the raw request

### Requirement: R-SRV-7 Every supported framework has a recipe

The docs SHALL show how to mount the server in Express, NestJS, Fastify, RelKit raw routes, React Router, Next.js,
Hono, Bun, Deno and edge runtimes, each as a code file that type-checks in `pnpm check`. The RelKit recipe SHALL use
an optional catch-all, export `GET` and `POST` separately (RelKit reserves `ALL`), and say that RelKit's middleware
runs before it while `limits` does the job of RelKit's validation and rate limits. The docs SHALL say a NestJS module
may come later.

#### Scenario: A recipe goes stale

- **WHEN** an export a recipe uses is renamed
- **THEN** `pnpm check` fails on that recipe's file

### Requirement: R-SRV-8 The server runs inside an existing backend

The docs SHALL show the server inside a backend framework's app (RelKit): agents in a package shared by the web app
and the backend, the server in the backend, server tools that call the backend's own functions, one raw route for
every feature, a web app with nothing backend-specific, and development through the backend's dev server and a Vite
proxy. The packages SHALL NOT depend on or name that framework.

#### Scenario: A server tool calls the backend

- **WHEN** a server tool's `execute` calls a backend function with the model's input
- **THEN** the agent gets the function's answer, and no backend code reaches the browser

#### Scenario: No framework in the packages

- **WHEN** the published packages are searched for `relkit`
- **THEN** it appears in no source file, dependency or export

### Requirement: R-SRV-9 Missing keys are reported and key values can be guarded

The server SHALL name a missing provider key, once, in its log and SHALL report the feature disabled in the manifest,
never with a key's value. `onSecret(value)` SHALL be called once for each key value the server reads, so a framework
can taint it.

#### Scenario: A missing key

- **WHEN** `models.fast` is `{ provider: "openai", model: "luna-5.6" }` and `OPENAI_API_KEY` is not set
- **THEN** the log names `OPENAI_API_KEY` once, and the manifest's `chat.enabled` is `false`

#### Scenario: React's taint

- **WHEN** the app passes `onSecret: (value) => taint("The API key never leaves the server.", process, value)`
- **THEN** passing a key value to a client component is a runtime error, with no model or key helper in app code

### Requirement: R-SRV-10 Telemetry is one option

`telemetry: { serviceName, … }` SHALL export the server's spans for every feature and serve the browser relay at
`/telemetry`. Without it the server SHALL export nothing and `/telemetry` SHALL answer 404.

#### Scenario: Turned on

- **WHEN** `telemetry: { serviceName: "field-store-nextjs" }` is set
- **THEN** chat and voice requests produce server spans and `POST /api/agents/telemetry` accepts the page's spans

### Requirement: R-SRV-11 `vite dev` runs the same server file

`webMCPAgents({ entry })` SHALL run the default export of `entry` inside `vite dev`, on the dev server's own origin,
with keys read from `.env` on the server side only, and reload it when the file or anything it imports changes.
`entry` SHALL be its only option, so development cannot serve other agents, tools, skills or models than production.
The existing refusal to start when a `VITE_*` variable is named like a secret SHALL apply.

#### Scenario: Same as production

- **WHEN** a Vite app's `api/agents/[...path].ts` registers `shopper` and the skills folder, and `vite.config.ts` has `webMCPAgents({ entry: "./api/agents/[...path].ts" })`
- **THEN** a conversation in `vite dev` sees the same agents, tools, skills and models as the deployed endpoint

#### Scenario: One command, one origin

- **WHEN** the person runs `npm run dev`
- **THEN** the chat's first `GET /api/agents` is answered by the server and the session cookie is set on the page's origin

#### Scenario: The file changes

- **WHEN** the developer edits a server tool imported by the entry
- **THEN** the next request uses the new code without restarting `vite dev`

### Requirement: R-SRV-12 A proxy works without the plugin

The docs SHALL show running the server file as its own process (for example `node --watch`) with Vite's
`server.proxy` forwarding `/api` to it, for apps whose backend already serves the route.

#### Scenario: A backend that serves the route

- **WHEN** an app's Vite config proxies `/api` to its backend, which mounts the server
- **THEN** the chat works in development with no webmcp-agents Vite plugin
