# @webmcp-agents/server

The server side of WebMCP agents: one agent server for the chat, voice, skills, server tools and observability. It
runs on Node 22+, Bun, Deno, edge runtimes and `vite dev`.

```sh
pnpm add @webmcp-agents/server @webmcp-agents/core @ai-sdk/anthropic   # the SDK of your provider
```

```ts
import { createWebMCPAgentServer } from "@webmcp-agents/server";
import { shopper } from "./agents";

export default createWebMCPAgentServer({ agents: [shopper] });
```

| Entry | What it gives you |
| --- | --- |
| `@webmcp-agents/server` | `createWebMCPAgentServer`, `defineServerTool`, `toNodeHandler`, skills, models, limits, telemetry (the `telemetry` option) |
| `@webmcp-agents/server/vite` | `webMCPAgents()`: the agent server inside `vite dev` |
| `@webmcp-agents/server/testing` | `mockModel`, the step helpers, request helpers, the mock chat and speech servers |

Provider SDKs (`@ai-sdk/*`, `@openrouter/ai-sdk-provider`) and the OpenTelemetry packages are optional peers, loaded
only when configured. Pages use `@webmcp-agents/client`.

Docs: <https://webmcp-agents.dev/docs>.
