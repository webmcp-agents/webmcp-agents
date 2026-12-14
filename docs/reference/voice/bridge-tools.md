---
description: "page_tools and call_page_tool: the two tools every hosted voice session gets, so it reaches the page's tools that appeared after it started."
---

# Bridge tools

A hosted voice session's tool list is fixed when it starts, but the page's tools change as the page changes. Every
hosted session (hosted realtime, ElevenLabs Agents) therefore also gets two generic tools: `page_tools` lists the
page's tools now, and `call_page_tool` calls one of them by name. Both paths, direct and bridged, run through the
chat's `context.callTool`: the cursor, the card, the agent's tool selection and the confirm gate apply the same way,
and a tool the page no longer has answers `Error [unavailable]`.

## Import

```ts
import {
  BRIDGE_INSTRUCTIONS, BRIDGE_LIMITS, BRIDGE_TOOL_NAMES, BRIDGE_TOOLS, CALL_PAGE_TOOL, PAGE_TOOLS,
  isBridgeTool, mayCall, pageTools, resultForModel, runBridgeTool, textResult, unavailableResult,
} from "@webmcp-agents/voice/realtime";
import type { AllowedPageTool, BridgeOptions, BridgeToolDefinition, PageToolsResult } from "@webmcp-agents/voice/realtime";
```

## Example

An engine's tool handler (what the chat's realtime engine does for every call):

```ts
const output = await runBridgeTool(context, { id: call.id, name: call.name, input: call.args }, { allowlist });
return resultForModel(output); // the text the model reads
```

## Options

`runBridgeTool`, `pageTools` and `mayCall` take `BridgeOptions`:

| Name | Type | Default | Description |
|---|---|---|---|
| `allowlist` | `AllowedPageTool[] \| null` | none (every tool) | The endpoint's allowlist (`{ name, description?, inputSchema? }`); `null` or absent when the server has none. |

## Returns

### The tools

| Tool | Input | Answers |
|---|---|---|
| `page_tools` | none | `{ tools: [{ name, description, inputSchema }], omitted? }`, as JSON text and as `structuredContent`: `context.tools` without the bridge's names and sub-agent delegates, through the allowlist, a pinned tool with the server's descriptor, capped as the server caps a tool list (`omitted`: how many the caps left out). |
| `call_page_tool` | `{ name: string, arguments?: object }` | That tool's own result, its card in the chat under the call's id. A bridge or delegate name, or one outside the allowlist, answers `Error [unavailable]`; no `name`, `Error [invalid_input]`. |

`BRIDGE_TOOLS` holds both definitions (`{ name, description, parameters }`, `parameters` a JSON Schema).
`BRIDGE_INSTRUCTIONS` is the line every hosted session's instructions end with: after a navigation, or for a tool not
in its list, use `page_tools`, then `call_page_tool`. The realtime endpoint keeps the same definitions and line as
`REALTIME_BRIDGE_TOOLS` and `REALTIME_BRIDGE_INSTRUCTIONS`.

### Functions

| Function | Returns | Description |
|---|---|---|
| `runBridgeTool(context, call, options?)` | `Promise<ToolOutput>` | Runs a session's tool call: a bridge tool here, any other through `context.callTool` after the allowlist. Never rejects. |
| `pageTools(context, options?)` | `ToolDescriptor[]` | What `page_tools` lists. |
| `mayCall(name, options?)` | `boolean` | Whether a session may call `name` at all: not a bridge or delegate tool, and allowed. |
| `resultForModel(output)` | `string` | A result as the model reads it: the text parts joined and cut at 4000 characters ("…(truncated)"), else the structured content as JSON when it is at most 8192 characters. |
| `isBridgeTool(name)` | `boolean` | `page_tools` or `call_page_tool`. |
| `textResult(text, isError?, structuredContent?)` / `unavailableResult(name)` | `ToolOutput` | Results in the tool-error convention (`Error [code]: …`). |

`BRIDGE_LIMITS`: the typed chat's caps, `{ text: 4000, structuredContentBytes: 8192, tools: 48, description: 1024,
schemaBytes: 8192 }`. A description is cut, a tool whose input schema is larger is left out, at most 48 tools.

## See also

- [`createRealtimeVoice`](./create-realtime-voice.md)
- [`createRealtimeHandler`](../chat/create-realtime-handler.md)
- [`createElevenLabsVoice`](./create-eleven-labs-voice.md): ElevenLabs Agents get the same two tools, registered once by [`setupElevenLabsAgent`](../chat/setup-eleven-labs-agent.md); there `call_page_tool`'s `arguments` is JSON text
