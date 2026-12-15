---
description: "The browser's side of the agent server: its manifest, the session it starts, and every route's URL from one base path."
---

# `@webmcp-agents/core/agent-server`

The browser's side of the [agent server](../server/create-web-mcp-agent-server.md): one client per server reads its
manifest, starts the session (answering a challenge when the server asks for one) and builds every route's URL from one
base path. `<WebAgentsProvider endpoint challenge>` creates one per mount, and the chat, the voice engines and the
telemetry relay read it.

Reference tier: a building block. `@webmcp-agents/core/agent-server` exports it for code that builds its own layer on the library, such as a chat or a voice engine of your own; most apps never import it.

## Import

```ts
import {
  createAgentServerClient,
  currentAgentServer,
  defaultAgentServer,
  provideAgentServer,
  CHALLENGE_HEADER,
  DEFAULT_AGENT_ENDPOINT,
} from "@webmcp-agents/core/agent-server";
```

The types `AgentServerClient`, `AgentServerClientOptions`, `AgentServerChallenge`, `AgentServerState`,
`AgentServerManifest` and `AgentServerFeature` come from the same entry.

## Example

<include meta='title="agent-server.ts"'>/_examples/shared/reference/core/agent-server.ts</include>

## Options

`createAgentServerClient(options?)` takes `AgentServerClientOptions`:

| Name | Type | Default | Description |
|---|---|---|---|
| `endpoint` | `string` | `"/api/agents"` (`DEFAULT_AGENT_ENDPOINT`) | The server's base path; a trailing slash is dropped. Every route is `{endpoint}/{feature}`. |
| `challenge` | `AgentServerChallenge` | none | Answers the server's session challenge: receives the public part the manifest carries (`{ siteKey }`) and returns a token, or a promise of one. A throw or an empty string starts no session. |
| `fetch` | `typeof fetch` | `globalThis.fetch` | The fetch it uses, for tests. |
| `explicit` | `boolean` | `false` | The app named `endpoint` itself. Without it, a `404` (or a page instead of JSON) is "this app has no agent server" and is not logged; with it, it is a mistake worth a console line. |

The other functions:

| Name | Type | Description |
|---|---|---|
| `provideAgentServer(client)` | `(client: AgentServerClient) => () => void` | Makes `client` the page's current server until the returned function is called. The latest one provided wins; removing it puts back the one before. The provider calls it. |
| `currentAgentServer()` | `() => AgentServerClient \| undefined` | The server the page's provider set up, for code outside React. Undefined without a provider, or under `endpoint={false}`. |
| `defaultAgentServer()` | `() => AgentServerClient` | The one client at `/api/agents`, shared by the page and created on first use: what a chat with no provider above it uses. |
| `CHALLENGE_HEADER` | `"x-web-agents-challenge"` | The header the page sends a challenge's token in, on the manifest `GET`. A server behind your own code reads it there. |
| `DEFAULT_AGENT_ENDPOINT` | `"/api/agents"` | The base path a provider uses when it is given none. |

## Returns

An `AgentServerClient`:

| Name | Type | Description |
|---|---|---|
| `endpoint` | `string` | The base path, without a trailing slash. |
| `explicit` | `boolean` | The app named the endpoint. |
| `url(feature)` | `(feature: AgentServerFeature) => string` | A route's URL: `{endpoint}/{feature}`, `feature` one of `"chat"`, `"transcribe"`, `"speech"`, `"realtime"`, `"telemetry"`. |
| `state()` | `() => AgentServerState` | The manifest's state: `{ status: "loading" }`, `{ status: "ready", manifest, session? }` (`session` is `"challenge-missing"` or `"challenge-failed"` when no session could start), or `{ status: "error", reason: "missing" \| "unreachable", message }`. |
| `manifest()` | `() => AgentServerManifest \| undefined` | The manifest once read. |
| `subscribe(listener)` | `(listener: () => void) => () => void` | Called on every state change; returns the unsubscribe function. |
| `load()` | `() => Promise<AgentServerState>` | Reads the manifest, once per client: later calls return the same promise. Nothing is requested before it. |
| `refresh()` | `() => Promise<AgentServerState>` | Reads it again: one request however many callers ask at once. |
| `fetch(feature, init?)` | `(feature: AgentServerFeature, init?: RequestInit) => Promise<Response>` | A request to a route, after the manifest (which starts the session). A `401 session_required` refreshes once and retries. |
| `setChallenge(challenge)` | `(challenge: AgentServerChallenge \| undefined) => void` | Replaces the challenge function. |

An `AgentServerManifest` is what `GET <endpoint>` answers, version 1: `agents` (every agent id), `chat` (`enabled`,
`models`, `default`), `transcription` (`enabled`, `maxDurationMs`), `speech` (`enabled`), `realtime` (`enabled`,
`provider`), `telemetry` (`enabled`) and `session` (`required`, `challenge`: the challenge's public part).

## Notes

- A challenge this tab has already seen is answered before the first `GET` (kept in sessionStorage per endpoint), else
  right after it, with a second `GET` carrying the token.
- Requests are `credentials: "same-origin"`: the session cookie goes only to the page's own origin.
- A server that is unreachable, or missing at an explicit endpoint, is logged once with "Server features are off".
- The current-server slot is on `globalThis`, so a source build and a dist build of the package share it.

## See also

- [The agent server](../../server/index.mdx), what the client talks to
- [`<WebAgentsProvider endpoint challenge>`](../client/react/web-agents-provider.md#props), which creates one
- [`createWebMCPAgentServer`](../server/create-web-mcp-agent-server.md), the server side
- [Adapter types](../client/adapter-types.md), for a chat of your own
