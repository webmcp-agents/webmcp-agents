---
description: "The realtime endpoint for voice mode on a hosted speech-to-speech model: it mints a short-lived credential for one session and sets that session's instructions and tools from the server."
---

# `createRealtimeHandler`

Creates the endpoint voice mode calls before it connects (the chat's own realtime engine, behind
[`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)'s `voice: { realtime: … }`): it asks the
provider for a short-lived credential for one session and answers only that credential. The browser names the agent
and lists the page's tools; the server validates the tools with the chat request's own rules, applies its allowlist
and the agent's tool selection, writes the instructions from its agent registry, and adds the two
[bridge tools](../voice/bridge-tools.md). Instructions or system text in the request are ignored. The provider's key
never leaves the server, in a response, an error or a log line.

## Import

```ts
import {
  createRealtimeHandler, DEFAULT_REALTIME_MODEL, REALTIME_BRIDGE_INSTRUCTIONS, REALTIME_BRIDGE_TOOLS,
  REALTIME_LIMITS, REALTIME_VOICE_NOTE,
} from "@webmcp-agents/chat/server";
import type {
  RealtimeAllowedTool, RealtimeEndpointInfo, RealtimeHandlerOptions, RealtimeModelSource,
  RealtimeRequestContext, RealtimeTokenResponse,
} from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="api/realtime.ts"'>/_examples/shared/reference/chat/create-realtime-handler.ts</include>

## Options

`createRealtimeHandler(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `RealtimeModelId \| RealtimeModelSource` | env `WEB_AGENTS_REALTIME_MODEL` ?? `"openai/gpt-realtime"` | A `"<provider>/<model>"` id whose provider can mint a realtime credential (`openai/…`, `google/…`; `xai/…` is accepted but kept off, see Notes), resolved with that provider's key from `env`; or `{ realtime, model, provider? }`, a provider's realtime factory the app built. A provider that cannot mint (`mistral/…`, `anthropic/…`) throws when the handler is created, naming the providers that can. |
| `agents` | `readonly WebAgent[]` | `[]` | The agents a request may name: a session's instructions and tool selection come from here by id. An unknown id gets 400. |
| `tools` | `readonly AllowedTool[]` | not set: every page tool is offered | The allowlist, as in [`createChatHandler`](./create-chat-handler.md): tools from `defineWebTool` (pinned: their description and schema come from the server) or tool ids. |
| `voice` | `string` | the provider's | The provider's voice name (`"marin"`, `"alloy"` on OpenAI). |
| `system` | `string` | `DEFAULT_SYSTEM_PROMPT` | The base prompt before the agent's instructions. |
| `requireAgent` | `boolean` | `false` | Refuse (400) a request that names no agent. |
| `maxDurationMs` | `number` | `600000` | The longest session. The engine's own limit is capped by it. Enforced by the page: it stops an honest client, not a script that holds a credential (see Notes). |
| `idleMs` | `number` | `60000` | Silence from both sides that ends a session. The engine's own limit is capped by it. Enforced by the page, like `maxDurationMs`. |
| `expiresAfterSeconds` | `number` | `60` | How long a minted credential may be used to start a session. An open session continues past it. On Google it is also the window in which the token can start sessions, any number of them. |
| `sessionConfig` | `Omit<Experimental_RealtimeSessionConfig, "instructions" \| "tools" \| "voice">` | none | More of the session's configuration, set by the server: turn detection, the transcription model, provider options. |
| `guard` | `(req) => Response \| undefined` (or a promise) | none | Runs first; return a Response to refuse (a rate limit, a session check). Cross-site browser requests are already refused. A public site needs one: every token starts a paid session. |
| `beforeProvider` | `(req, context: RealtimeRequestContext) => Response \| undefined` (or a promise) | none | Runs after the request passed every check, right before the provider mints; return a Response to refuse. The place for a daily budget of sessions (as the chat handler's `beforeModel`): a request refused anyway (malformed, an unknown agent, no key) never reaches it. `context`: `{ model, agent?, tools }` (the tool count), never the instructions or tool contents. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where the provider keys and `WEB_AGENTS_REALTIME_MODEL` come from. |
| `redact` | `RedactOptions \| Redactor` | the process's redactor (`getRedactor()`) | This handler's redaction rules for what it logs, since a provider's error can echo a key or a person's words: options or a ready `Redactor` ([`createRedactor`](../core/create-redactor.md)). |

A malformed bound (zero, negative, not a number) throws when the handler is created.

## Returns

`(req: Request) => Promise<Response>`. Export it as the route's `GET` and `POST`.

| Request | Response |
|---|---|
| `GET` | `200 RealtimeEndpointInfo`: `{ enabled, model, provider, limits: { maxDurationMs, idleMs }, allowlist, agents, fixed }`. `allowlist` is `null` without `tools`, else `[{ name, description?, inputSchema? }]` (a pinned tool carries the server's descriptor). Never a variable name. |
| `POST` `{ sessionConfig: { tools, inputAudioTranscription? } }` (the AI SDK session's own request), the agent's id in `?agent=`; or `{ agent, tools, language? }` | `200 RealtimeTokenResponse`: `{ token, url, expiresAt?, tools, limits }`, `cache-control: no-store`. `tools` is what the session got: the page's allowed tools, then `page_tools` and `call_page_tool`. |
| `OPTIONS` | `204` |
| Another method | `405 { error: "method_not_allowed" }` |
| A cross-site browser request | `403 { error: "forbidden" }` |
| Larger than the chat's body limit | `413 { error: "request_too_large" }` |
| Not JSON, invalid tools, an unknown agent, no agent with `requireAgent` | `400 { error: "bad_request" }` |
| The key or the provider's package is missing | `503 { error: "voice_not_configured" }`; the server log names the variable, once |
| The provider refused to mint | `502 { error: "voice_failed" }`; the server log has the provider's message and request id with every key masked |

## Notes

- The session's instructions are, in order: the base prompt, the page's path (from the request's same-origin
  `Referer`), the agent's instructions, the language line when the request names one, `REALTIME_VOICE_NOTE` (speak
  briefly; speech never confirms), and `REALTIME_BRIDGE_INSTRUCTIONS`.
- Tools go through the chat request's schema (`chatRequestSchema`: names, counts, description and schema sizes), then
  the allowlist, then the agent's selection. Sub-agent delegates and a page tool named like a bridge tool are dropped:
  sub-agents and skills do not apply to a hosted session, whose model runs at the provider.
- Input and output transcription are always on: both sides' words become the chat's messages.
- A credential opens one session, and whoever holds it talks to that session directly. What the endpoint guarantees is
  that the instructions and tools it mints with come from the server: the page cannot set them through it.

- What bounds a session on the server is `guard` (per IP) and `beforeProvider` (a daily budget of credentials).
  `maxDurationMs` and `idleMs` are kept by the page; a script that mints a credential and connects itself is held by
  the provider's own cap (OpenAI: 60 minutes; Google: 15 minutes of audio without compression) and, on OpenAI, can
  change the session's instructions and tools with `session.update`. Google locks the setup it was minted with.
- Google: `@ai-sdk/google` mints with `uses: 0` (Google's default is one session per token) and no option to change
  it, so a token can start several sessions within `expiresAfterSeconds`. Keep it short.
- xAI: `@ai-sdk/xai`'s credential request sends only the expiry (xAI's client-secret endpoint takes no session), so the
  instructions would come from the browser. Until that changes an `xai/…` model (or an app's own xAI factory with
  `provider: "xai"`) is reported not enabled, the reason in the server log.
- GET's `fixed` lists the `sessionConfig` keys the server set; the page leaves them out of its own `session.update`.
- A provider failure is logged with its message masked by the env's keys; for an app's own model (whose key the
  handler cannot see) only the HTTP status and the provider's error code are logged.
- The AI SDK's `getToken` takes no abort signal: a request gone before the call mints nothing, one gone during it gets
  499 and the credential is dropped.

## See also

- [Voice mode](../../more/voice-mode.mdx): the page's side, from the agent server's manifest
- [`createRealtimeVoice`](../voice/create-realtime-voice.md) (deprecated): the engine an app used to create
- [Bridge tools](../voice/bridge-tools.md)
- [`createTranscriptionHandler`](./create-transcription-handler.md): the dictation endpoint, same shape
