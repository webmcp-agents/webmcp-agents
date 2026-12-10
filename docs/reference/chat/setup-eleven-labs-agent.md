---
description: "Registers the two bridge tools on your ElevenLabs agent once, from a script, so voice mode can reach the page's tools."
---

# `setupElevenLabsAgent`

Registers `page_tools` and `call_page_tool` as client tools on your ElevenLabs agent. An ElevenLabs client tool must
exist in the agent's configuration before a conversation can call it, so the page's own tools (which change from page
to page) cannot be registered per session: the agent lists the page's tools with `page_tools` and runs one with
`call_page_tool`, and [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md) answers both in the page, under
the cursor. Run it once from a script, and again after upgrading this package. A second run changes nothing.

The agent's model and prompt stay as they are on ElevenLabs: the chat handler's model, instructions and skills do not
apply to it.

## Import

```ts
import { elevenLabsBridgeTools, ELEVENLABS_TOOL_TIMEOUT_SECS, ElevenLabsSetupError, setupElevenLabsAgent } from "@webmcp-agents/chat/server";
import type { ElevenLabsSetupOptions, ElevenLabsSetupResult, ElevenLabsSetupTool } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="scripts/setup-elevenlabs.ts"'>/_examples/shared/reference/chat/setup-eleven-labs-agent.ts</include>

## Options

`setupElevenLabsAgent(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `agentId` | `string` | required | The agent to register the tools on. |
| `responseTimeoutSecs` | `number` | `120` | How long the agent waits for a bridge tool's answer, 1–120 seconds (ElevenLabs' range). A confirm-gated tool answers as soon as it parks, so this bounds slow tools, not the person's click. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where `ELEVENLABS_API_KEY` comes from. |
| `baseUrl` | `string` | `"https://api.elevenlabs.io"` | ElevenLabs' API origin. |
| `fetch` | `typeof fetch` | `fetch` | What every request goes through. |

## Returns

`Promise<ElevenLabsSetupResult>`: `{ agentId, tools, attached }`. `tools` has one entry per bridge tool,
`{ name, id, action }`, where `action` is `created`, `updated` (its definition differed and was replaced) or
`unchanged`. `attached` is whether the agent's tool list changed.

It throws an `ElevenLabsSetupError` when `ELEVENLABS_API_KEY` is missing or ElevenLabs refuses a request (`status` is
the HTTP status; the message holds ElevenLabs' answer with every key masked), a `TypeError` without `agentId`, and a
`RangeError` for a timeout outside 1–120.

## Notes

- Steps: list the workspace's client tools (`GET /v1/convai/tools?types=client`, every page), read the agent
  (`GET /v1/convai/agents/{agent_id}`), create a missing tool (`POST /v1/convai/tools`) or update one whose definition
  differs (`PATCH /v1/convai/tools/{tool_id}`), then add the ids the agent lacks to
  `conversation_config.agent.prompt.tool_ids` (`PATCH /v1/convai/agents/{agent_id}`), keeping its other tools
  ([create](https://elevenlabs.io/docs/eleven-agents/api-reference/tools/create),
  [list](https://elevenlabs.io/docs/eleven-agents/api-reference/tools/list),
  [update](https://elevenlabs.io/docs/eleven-agents/api-reference/tools/update),
  [agent update](https://elevenlabs.io/docs/eleven-agents/api-reference/agents/update),
  [client tools](https://elevenlabs.io/docs/agents-platform/customization/tools/client-tools)).
- Each tool is `type: "client"`, `expects_response: true` ("block the conversation until the client responds") and
  `response_timeout_secs: 120`, so a slow page tool has time to finish. A confirm-gated tool answers when it parks (the
  engine sends its result later as context). Past the timeout the agent is told the tool did not answer.
- The definitions come from the chat server's copy of the bridge tools (`REALTIME_BRIDGE_TOOLS`), with one change:
  ElevenLabs' parameter schema cannot describe a free-form object, so `call_page_tool`'s `arguments` is a string of
  JSON text (`"{\"qty\": 2}"`), and the browser engine parses it back. `elevenLabsBridgeTools(timeout)` returns the
  exact `tool_config` objects sent.
- A tool of the same name already on the agent is reused first; ElevenLabs keeps the values it was sent and may add
  defaults of its own, which do not count as a difference.

## See also

- [`createElevenLabsHandler`](./create-eleven-labs-handler.md): the token endpoint
- [`createElevenLabsVoice`](../voice/create-eleven-labs-voice.md): the page's side
- [Bridge tools](../voice/bridge-tools.md)
