---
description: "The endpoint for voice mode on an ElevenLabs agent: it answers a conversation token so a private agent is reached without the API key leaving the server."
---

# `createElevenLabsHandler`

Creates the endpoint [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md) calls before it connects: it asks
ElevenLabs for a conversation token for your agent and answers only that token. The agent, its model and its prompt
live on ElevenLabs, so this handler's job is the credential and the rules the page keeps (the tool allowlist, the
session bounds); the chat handler's model, instructions and skills do not apply to an ElevenLabs conversation. The
`ELEVENLABS_API_KEY` never leaves the server, in a response, an error or a log line.

Run [`setupElevenLabsAgent`](./setup-eleven-labs-agent.md) once first: it registers the two bridge tools on the agent.

## Import

```ts
import { createElevenLabsHandler, ELEVENLABS_API_URL, ELEVENLABS_KEY_ENV, elevenLabsKey } from "@webmcp-agents/chat/server";
import type {
  ElevenLabsAllowedTool,
  ElevenLabsEndpointInfo,
  ElevenLabsHandlerOptions,
  ElevenLabsRequestContext,
  ElevenLabsTokenResponse,
} from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="api/elevenlabs.ts"'>/_examples/shared/reference/chat/create-eleven-labs-handler.ts</include>

## Options

`createElevenLabsHandler(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `agentId` | `string \| readonly string[]` | required | Your ElevenLabs agent's id (`"agent_01…"`), or several. A request naming another id gets 400; one naming none gets the first. A missing or malformed id throws when the handler is created. |
| `tools` | `readonly AllowedTool[]` | not set: every page tool the page's agent may use | The allowlist, as in [`createChatHandler`](./create-chat-handler.md): tools from `defineWebTool` or tool ids. GET reports it and the browser engine keeps it: `call_page_tool` refuses anything else. |
| `guard` | `(req) => Response \| undefined` (or a promise) | none | Runs right after the cross-site check, before any work; return a Response to refuse (a rate limit, a session check). A public site needs one: every token starts a paid conversation. |
| `beforeProvider` | `(req, context: ElevenLabsRequestContext) => Response \| undefined` (or a promise) | none | Runs after the request passed every check, right before ElevenLabs is asked; return a Response to refuse. The place for a daily budget of conversations: a request refused anyway (no key, malformed, an unknown agent) never reaches it. `context`: `{ agentId }`. |
| `maxDurationMs` | `number` | `600000` | The longest session; the engine's own limit is capped by it. Enforced by the page (see Notes). |
| `idleMs` | `number` | `60000` | Silence from both sides that ends a session; the engine's own limit is capped by it. Enforced by the page. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where `ELEVENLABS_API_KEY` comes from. |
| `baseUrl` | `string` | `"https://api.elevenlabs.io"` | ElevenLabs' API origin (an EU data-residency workspace uses `https://api.eu.residency.elevenlabs.io`). |
| `fetch` | `typeof fetch` | `fetch` | What the token request goes through. |

A malformed bound (zero, negative, not a number) throws when the handler is created.

## Returns

`(req: Request) => Promise<Response>`. Export it as the route's `GET` and `POST`.

| Request | Response |
|---|---|
| `GET` | `200 ElevenLabsEndpointInfo`: `{ enabled, agents, limits: { maxDurationMs, idleMs }, allowlist }`. `allowlist` is `null` without `tools`. Never a variable name or the key. |
| `POST` `{ agentId? }` | `200 ElevenLabsTokenResponse`: `{ token, agentId, limits }`, `cache-control: no-store`. Nothing else ElevenLabs answers is passed on. |
| `OPTIONS` | `204` |
| Another method | `405 { error: "method_not_allowed" }` |
| A cross-site browser request | `403 { error: "forbidden" }` |
| Larger than the chat's body limit | `413 { error: "request_too_large" }` |
| Not JSON, an agent id not configured | `400 { error: "bad_request" }` |
| `ELEVENLABS_API_KEY` is missing | `503 { error: "voice_not_configured" }`; the server log names the variable, once (on GET too, which the page asks first) |
| ElevenLabs refused | `502 { error: "voice_failed" }`; the server log has its status and answer with every key masked |
| The request went away | `499 { error: "aborted" }` (a token minted meanwhile is dropped) |

## Notes

- The token comes from `GET /v1/convai/conversation/token?agent_id=…` with the `xi-api-key` header, which answers
  `{ token, conversation_id }`; the SDK opens a WebRTC conversation with it
  ([conversation token](https://elevenlabs.io/docs/eleven-agents/api-reference/conversations/get-webrtc-token),
  [JavaScript SDK](https://elevenlabs.io/docs/eleven-agents/libraries/java-script)). ElevenLabs does not state the
  token's lifetime there; treat it as good for starting one conversation soon.
- Nothing a person says reaches this handler: the browser talks to ElevenLabs directly. The handler records no
  telemetry.
- `elevenLabsKey(env)` reads `ELEVENLABS_API_KEY` (`ELEVENLABS_KEY_ENV`) from `env` as the handler does, trimmed, or
  `undefined` when it is missing or blank: a check for whether voice mode is configured.
- `maxDurationMs` and `idleMs` are kept by the page; a script holding a token is held by the agent's own "max
  conversation duration" on ElevenLabs. Set that too.
- The allowlist is enforced in the browser, on `call_page_tool`: ElevenLabs runs client tools in the page, so there is
  no server step between the agent and the page's tools. It keeps an honest page to the server's list; the confirm gate
  and the agent's tool selection still apply to every call.
- The chat handler's model, instructions and skills do not apply: write the agent's prompt on ElevenLabs. Add a line
  like this one so it speaks briefly and knows a click confirms: "You are talking by voice: reply in short sentences.
  Speech never confirms anything: a tool that waits for confirmation needs the person's click on Confirm."

## See also

- [`setupElevenLabsAgent`](./setup-eleven-labs-agent.md): registers the bridge tools on the agent
- [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md): the page's side
- [`createRealtimeHandler`](./create-realtime-handler.md): the same shape for a hosted realtime model
