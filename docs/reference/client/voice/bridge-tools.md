---
description: "page_tools, call_page_tool and end_call: the tools every hosted voice session gets, so it reaches the page's tools that appeared after it started and can hang up."
---

# Bridge tools

A hosted voice session's tool list is fixed when it starts, but the page's tools change as the page changes. Every
hosted session (the agent server's realtime voice, or an engine of your own) therefore also gets two generic tools: `page_tools` lists the
page's tools now, and `call_page_tool` calls one of them by name. A third, `end_call`, lets the agent hang up when the
person says goodbye or asks it to end the call. Both paths, direct and bridged, run through the
chat's `context.callTool`: the cursor, the card, the agent's tool selection and the confirm gate apply the same way,
and a tool the page no longer has answers `Error [unavailable]`.

Reference tier: a building block. `@webmcp-agents/client/voice/realtime` exports it for code that builds its own layer on the library; most apps
never import it.

## Import

```ts
import {
  BRIDGE_TOOLS, CALL_PAGE_TOOL, END_CALL, PAGE_TOOLS, resultForModel, runBridgeTool, textResult,
  capLimits, createSessionBounds,
} from "@webmcp-agents/client/voice/realtime";
import type {
  AllowedPageTool, BridgeOptions, BridgeToolDefinition,
  BoundReason, SessionBounds, SessionLimits,
} from "@webmcp-agents/client/voice/realtime";
```

## Example

An engine's tool handler (what the chat's realtime engine does for every call):

```ts
const output = await runBridgeTool(context, { id: call.id, name: call.name, input: call.args }, { allowlist });
return resultForModel(output); // the text the model reads
```

## Options

`runBridgeTool` takes `BridgeOptions`:

| Name | Type | Default | Description |
|---|---|---|---|
| `allowlist` | `AllowedPageTool[] \| null` | none (every tool) | The endpoint's allowlist (`{ name, description?, inputSchema? }`); `null` or absent when the server has none. |

## Returns

### The tools

| Tool | Input | Answers |
|---|---|---|
| `page_tools` | none | `{ tools: [{ name, description, inputSchema }], omitted? }`, as JSON text and as `structuredContent`: `context.tools` without the bridge's names and sub-agent delegates, through the allowlist, a pinned tool with the server's descriptor, capped as the server caps a tool list (`omitted`: how many the caps left out). |
| `call_page_tool` | `{ name: string, arguments?: object }` | That tool's own result, its card in the chat under the call's id. A bridge or delegate name, or one outside the allowlist, answers `Error [unavailable]`; no `name`, `Error [invalid_input]`. |
| `end_call` | none | Nothing: the engine ends the session (`reason: "agent"`) once the reply under way has been said, 8 s at most. It never reaches the page, and `call_page_tool` refuses it. `runBridgeTool` does not handle it: an engine of your own checks the name first. |

`BRIDGE_TOOLS` holds the three definitions (`{ name, description, parameters }`, `parameters` a JSON Schema);
`PAGE_TOOLS`, `CALL_PAGE_TOOL` and `END_CALL` are their names. The agent server's realtime sessions get the same definitions, and
their instructions end with one line on them: after a navigation, or for a tool not in its list, call `page_tools`,
then `call_page_tool`. Give a session of your own the same line.

### Functions

| Function | Returns | Description |
|---|---|---|
| `runBridgeTool(context, call, options?)` | `Promise<ToolOutput>` | Runs a session's tool call: a bridge tool here, any other through `context.callTool` after the allowlist. Never rejects. |
| `resultForModel(output)` | `string` | A result as the model reads it: the text parts joined and cut at 4000 characters ("…(truncated)"), else the structured content as JSON when it is at most 8192 characters. |
| `textResult(text, isError?, structuredContent?)` | `ToolOutput` | A result in the tool-error convention (`Error [code]: …`). |

The caps are the typed chat's: a result's text 4000 characters, its structured content 8192 bytes, at most 48 tools,
each description cut at 1024 characters, and a tool whose input schema is over 8192 bytes left out.

### Session bounds

The same entry holds the clocks that end a hosted session, as the chat's own realtime voice keeps them: after a
stretch with no speech from either side, and after a maximum length. No provider binds a session's length when it
mints the credential, so an engine of your own keeps these in the page.

| Function | Returns | Description |
|---|---|---|
| `capLimits(own, endpoint)` | `SessionLimits` | Each limit as the smaller of the engine's own and the endpoint's (both `Partial<SessionLimits>`; a missing, zero or invalid value does not count), else the default: 10 minutes, and 60 s without speech. The page cannot raise the server's limits. |
| `createSessionBounds(limits, onEnd)` | `SessionBounds` | The two clocks for `limits`. `onEnd(reason)` is called at most once, `reason` a `BoundReason`: `"idle"` or `"max-duration"`. |

A `SessionLimits` is `{ maxDurationMs, idleMs }`, both in ms. A `SessionBounds` has `start()` (the session is
connected: both clocks start; idempotent), `activity()` (speech from either side: the idle clock starts again),
`hold()` (something is under way, such as a reply playing or a tool running: the idle clock waits until every hold's
returned release function is called) and `stop()` (the session ended: both clocks stop for good). At the maximum
length a session ends after the current reply or tool, waiting at most 30 s for it.

## See also

- [`createWebMCPAgentServer`](../../server/create-web-mcp-agent-server.md) (`voice.realtime`), the sessions the chat's voice mode runs
- [The Next.js example's ElevenLabs voice](../../../examples/nextjs.mdx#elevenlabs-voice): app code that registers the same two tools on an ElevenLabs agent; there `call_page_tool`'s `arguments` is JSON text
