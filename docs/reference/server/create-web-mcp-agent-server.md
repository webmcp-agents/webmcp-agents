---
description: "One server for everything a page's agents need from the backend: the manifest, the chat, voice and the telemetry relay on one route, with sessions and limits, mounted in any framework."
---

# `createWebMCPAgentServer`

One server for everything a page's agents need from the backend: the manifest, the chat, dictation, read-aloud,
realtime voice and the telemetry relay, on one route, with sessions on and the same limits in front of every feature.
It returns `{ fetch, GET, POST, OPTIONS }`, so it mounts as a default export, a route file's methods, or through
[`toNodeHandler`](./to-node-handler.md) in a Node framework.

## Import

```ts
import { CHALLENGE_HEADER } from "@webmcp-agents/core/agent-server";
import { createWebMCPAgentServer } from "@webmcp-agents/server";
import type {
  AgentServerFeature, AgentServerLimits, AgentServerManifest, AgentServerOptions, AgentServerSessionOptions,
  AgentServerTelemetry, AgentServerVoiceOptions, BeforeContext, BeforeFeature, RealtimeFeatureOptions,
  RequestHook, ServerModel, ServerModelSpec, SessionChallenge, SpeechFeatureOptions,
  TranscriptionFeatureOptions, WebMCPAgentServer,
} from "@webmcp-agents/server";
```

## Example

<include meta='title="api/agents/[...path].ts"'>/_examples/shared/reference/server/create-web-mcp-agent-server.ts</include>

## Options

`createWebMCPAgentServer(options?)`. Every feature is off unless its option is given; sessions are on unless
`session: false`.

| Name | Type | Default | Description |
|---|---|---|---|
| `agents` | `readonly WebAgent[]` | none | The agents the page may name ([`defineWebAgent`](../core/agent/define-web-agent.md)), sub-agents included: the server's trusted copy of their instructions, and each agent's `tools` and `ui` are its allowlist. A request naming another id is `400`. Without agents the model may use every page tool (logged once in development). Turns chat on. |
| `models` | `Record<string, ServerModel>` | one model, `"default"`: `WEB_AGENTS_MODEL`, else Claude Opus | The models by names you choose; the first is the default. The page sends a name, never a provider or an id; an unknown name is `400 model_not_allowed`. A misspelt provider throws at start-up with the closest; a missing key is named once in the log and turns that model off. Turns chat on. See [Models](#models). |
| `tools` | `readonly ServerTool[]` | none | [Server tools](./define-server-tool.md), named by id in an agent's `tools` (an agent without a list gets them all). Their code never reaches the browser; their results reach it sealed to the session, with the redacted `display` line. Two tools with one id, or a skill tool's id, throw at start-up. A page tool with a server tool's id is dropped. |
| `skills` | `SkillSources` | none | [Agent skills](../../more/agent-skills.mdx), as [`skillsFrom`](./skills-from.md), [`defineSkill`](./define-skill.md) and [`remoteSkills`](./remote-skills.md) give them. |
| `voice` | `AgentServerVoiceOptions` | none | `{ transcription, speech, realtime }`, each `true` for the defaults or its own options. See [Voice](#voice). |
| `session` | `false \| AgentServerSessionOptions` | on | The signed session cookie the manifest `GET` sets; a `POST` without a valid one is `401 session_required`. `false` turns sessions off. See [Session](#session). |
| `limits` | `AgentServerLimits` | no limit | Origin, rate and budget limits, counted in `limits.store`. See [Limits](#limits). |
| `guard` | `(req) => Response \| undefined` (or a promise) | none | Runs on every request after the origin check and before the session check; a `Response` it returns is sent. For a rule `limits` does not cover (a blocked network, an auth check). |
| `before` | `(req, { feature, session }) => Response \| undefined` (or a promise) | none | Runs before each model call and each transcription, speech or realtime provider call, after the request is validated; a `Response` it returns is sent instead. `feature` is `"chat"`, `"transcribe"`, `"speech"` or `"realtime"`. Per-feature budgets go here. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where provider keys, `WEB_AGENTS_*` and `NODE_ENV` are read (Astro's `getSecret`, a Worker's bindings). |
| `redact` | `RedactOptions \| Redactor` | the process's redactor (`getRedactor()`) | The redaction rules for everything the server logs and every error it sends, on every route ([`createRedactor`](../core/redact/create-redactor.md)). |
| `waitUntil` | `(promise: Promise<unknown>) => void` | found on its own | Keeps work alive after a response is sent (a host's `waitUntil`, Next.js's `after`): span exports. |
| `onSecret` | `(value: string) => void` | none | Called once, when the server is created, with each key value it reads (provider keys, the session secret), so a framework can taint it: `taintUniqueValue("…", process, value)` in Next.js. |
| `manifest` | `{ models?: boolean }` | `{ models: true }` | What the public manifest shows. `models: false` leaves the model names out (the chat then shows no model picker). |
| `telemetry` | `AgentServerTelemetry` | none | `true` for the `OTEL_*` defaults, or the layer's settings (`ObservabilityConfig`, see [the `telemetry` option](../../observability/telemetry-option.mdx)): spans for every route (a server tool's `execute_tool` span under its step) and the browser's relay at `POST <base>/telemetry`, which the manifest announces. Without it, `/telemetry` is `404`. |

### Models

An entry of `models` is `{ provider, model, maxOutputTokens? }` (`ServerModelSpec`) or a model instance from a
provider package (`openai("gpt-5.5")`, a test's mock). `provider` is one of the chat providers
or `"gateway"` (then `model` is `"<vendor>/<model>"`). `maxOutputTokens` caps that model's output per step (default
8192); it must leave room for reasoning on a model that always thinks. Names are 1 to 64 letters, digits, `_`, `.` or
`-`. An agent whose `model` is one of these names runs that model; any other name, a provider id included, stops the server at start.

### Voice

| Name | Type | Default | Description |
|---|---|---|---|
| `transcription` | `boolean \| TranscriptionFeatureOptions` | off | `POST <base>/transcribe`, dictation. `true`: the model from `WEB_AGENTS_TRANSCRIPTION_MODEL`, else the [handler's default](/reference/server/create-web-mcp-agent-server). The options are that handler's own (`model`, `maxDurationMs`, `maxBytes`, `providerOptions`). |
| `speech` | `boolean \| SpeechFeatureOptions` | off | `POST <base>/speech`, read-aloud. `true`: `WEB_AGENTS_SPEECH_MODEL`, else the [handler's default](/reference/server/create-web-mcp-agent-server). |
| `realtime` | `boolean \| RealtimeFeatureOptions` | off | `POST <base>/realtime`, a short-lived credential for voice mode. `{ provider, model, voice, maxDurationMs, idleMs, … }`; default `WEB_AGENTS_REALTIME_MODEL`, else `"openai/gpt-realtime"`. A session gets only the requesting agent's page tools. |

### Session

| Name | Type | Default | Description |
|---|---|---|---|
| `secret` | `string` | `WEB_AGENTS_SESSION_SECRET` from `env` | The HMAC key, at least 32 characters, the same on every instance. Without one the server throws at start-up in production (`NODE_ENV=production`); in development it uses a random key for the process and says so once. Server tools' results are sealed with it too. |
| `ttl` | `number` | `1800` | Seconds a session lives without a request. |
| `maxAge` | `number` | `86400` | Seconds after which a session is no longer extended. |
| `cookie` | `string` | `"web_agents_session"` | The cookie's name. |
| `challenge` | `SessionChallenge` | none | A bot check gating new sessions: `{ public, verify(token, req) }`. `public` goes to the browser in the manifest; `verify` gets the token the page sent in the `x-web-agents-challenge` header (`CHALLENGE_HEADER`) and returns `true` to start a session. No vendor is named by the library. |

### Limits

| Name | Type | Default | Description |
|---|---|---|---|
| `origin` | `"same"` | not set | A `POST` must carry this server's own `Origin` (a browser always sends it), so a script that sends none, or another site's, gets `403` before any other work. A browser's cross-site request is refused either way. |
| `perMinute` | `number` | no limit | Requests per visitor per minute. Each model step is one request: leave room for a 4–5 step turn. |
| `perDay` | `number` | no limit | Requests per visitor per day (fixed window). |
| `perSession` | `number` | no limit | Requests per session over its life: a session past it has to start a new one. |
| `daily` | `number` | no limit | Requests per day across every visitor: the site's budget. |
| `store` | [`LimitStore`](./limit-store.md) | in memory, per instance | Where the counts live. Pass one over your database to count across instances. |

## Returns

`WebMCPAgentServer`: `{ fetch, GET, POST, OPTIONS, manifest }`. Each method is `(req: Request, ...host) =>
Promise<Response>` on the same router; `manifest` is the `AgentServerManifest` it serves.

| Request | Response |
|---|---|
| `GET <base>` | `200` the manifest `{ version: 1, agents, chat: { enabled, models?, default? }, transcription, speech, realtime, telemetry, session: { required, challenge? } }`, with `Set-Cookie` when a session starts |
| `POST <base>/chat` | The chat's stream (`text/event-stream`): the AI SDK UI message stream |
| `POST <base>/transcribe`, `/speech`, `/realtime`, `/telemetry` | That feature's answer |
| `OPTIONS` | `204` |
| A feature that is off | `404 { error: "not_found" }` |
| `GET` on a feature, or another method | `405 { error: "method_not_allowed" }` with `Allow` |
| A cross-site browser request / another `Origin` with `origin: "same"` | `403 forbidden` / `403 forbidden_origin` |
| A `POST` without a session | `401 session_required` |
| Over a limit | `429 rate_limited` with `Retry-After` |
| An unknown agent / an unknown model name | `400 bad_request` (`reason: "unknown_agent"`) / `400 model_not_allowed` |
| The model's key is missing | `503 chat_disabled` |

## Notes

- Routing is by method and the path's last segment, wherever it is mounted; the base path is the request's path minus
  a feature segment, and scopes the session cookie. A mount path that itself ends in a feature name is not supported.
- The order of checks: origin, `guard`, session, `limits`, the body, `before`, the feature.
- The manifest lists model names, never a provider, an id, a key or a key's name.
- A limit store that throws lets requests through, logged once.
- `server["~models"]` is type-only: `keyof typeof server["~models"]` types a model name on the page.
- It replaces 0.8's `createChatHandler` and voice handlers ([Migration](../../more/migration.mdx#create-chat-handler)).

## See also

- [The agent server](../../server/index.mdx)
- [Mount it in your framework](../../server/frameworks.mdx)
- [Access](../../server/access.mdx)
- [`defineServerTool`](./define-server-tool.md), [`toNodeHandler`](./to-node-handler.md), [`LimitStore`](./limit-store.md), [`webMCPAgents`](./web-mcp-agents.md)
