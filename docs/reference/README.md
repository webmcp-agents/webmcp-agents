---
slug: reference
description: "Reference for every public API of the @webmcp-agents/* packages, one page per API."
---

# API reference

Reference for every public API of `@webmcp-agents/core`, `client` and `server`, one page per API. Every page has the same shape:
an import line, a complete example, one table row per option (type, default, what it is for), what it returns, the
edge cases, and where to read more. Each package folder starts with a README that lists its APIs.

New here? Reference is for looking things up. To learn the library, [install it in your framework](<../(get-started)/installation/index.mdx>)
and follow the Build path from [Define a tool](../build/define-a-tool.mdx); [How it works](../concepts/how-it-works.mdx)
explains the ideas behind it.

The packages make an agent's work on a [WebMCP](https://developer.chrome.com/docs/ai/webmcp) page
(`document.modelContext`) visible to the person using it: a ghost cursor, fields typed in place, a parked "confirm"
state. A tool is `execute` plus an optional `target`: nothing is added to your markup for the cursor, which finds controls
by role and accessible name.

## Packages

Three packages, picked by where the code runs ([The three packages](../concepts/packages.mdx) lists every entry).
Each folder of the Reference is one package, with a group per entry.

| Package | What it's for | Docs |
|---|---|---|
| `@webmcp-agents/core` | What the page and the server share: typed tools (`defineWebTool`), agents (`/agent`), `createWebAgents`, the agent cursor, the locator, `executeTool`, tool error codes, the WebMCP types, redaction (`/redact`), the polyfill (`/polyfill`) and the Vitest kit (`/testing`) | [core](./core/README.md) |
| `@webmcp-agents/client` | The browser: `<WebAgentsProvider>` and `useWebTool` (`/react`), the chat (`/chat`, `/ui`), ready-made tools (`/tools`), voice (`/voice`), an on-device model (`/local`), telemetry (`/telemetry`), the devtools (`/devtools`) and the chat's test kit (`/testing`) | [client](./client/README.md) |
| `@webmcp-agents/server` | The agent server (`createWebMCPAgentServer`): models, keys, skills, server tools, voice and telemetry in one route, its Vite plugin (`/vite`) and its test kit (`/testing`) | [server](./server/README.md) |

## Where to start

- **New to the library:** [Installation](<../(get-started)/installation/index.mdx>), then the Build path:
  [Define a tool](../build/define-a-tool.mdx), [Define an agent](../build/define-an-agent.mdx),
  [Add the chat](../build/add-the-chat.mdx).
- **Make a page agent-ready:** write a tool in a component with [`useWebTool`](./client/react/use-web-tool.md), put the app-wide
  ones in a catalog with [`defineWebTool`](./core/define-web-tool.md) and hand it to
  [`<WebAgentsProvider tools={tools}>`](./client/react/web-agents-provider.md) (or
  [`createWebAgents`](./core/create-web-agents.md) without React). Add [common tools](./client/README.md) beside yours.
- **Call a tool or an agent from your own UI:** `tool.invoke(…)` ([`defineWebTool`](./core/define-web-tool.md)),
  `agent.invoke(…)` ([`defineWebAgent`](./core/agent/define-web-agent.md)), or
  [`useWebAgent`](./client/chat/use-web-agent.md) for live status.
- **Show what the agent does:** [`installAgentVisuals`](./core/install-agent-visuals.md) (the provider installs it for
  you) and [`cursor.css`](./core/cursor-css.md). Control which element the cursor goes to with a
  [`target`](./core/define-web-tool.md#where-the-cursor-goes) and [`locate`](./core/locate.md).
- **Add the chat:** [`<AgentChat agent={…} />`](./client/chat/agent-chat.md) (it talks to your
  [agent server](./server/create-web-mcp-agent-server.md); `model`
  names a server model, and [`createLocalLLM`](./client/local/create-local-llm.md) as `llm` adds an on-device one).
- **When a tool fails:** every failure carries a code (`Error [timeout]: …`), see [tool error codes](./core/tool-error.md).
- **Debug tools:** the devtools panel (Alt+Shift+A), which [`<WebAgentsProvider>`](./client/react/web-agents-provider.md) installs in development: each tool's control, fields and `match`. Without the provider: [`installWebAgentsDevtools`](./client/devtools/install-web-agents-devtools.md).
- **Deploy the examples:** [Deploy](../more/deploy.md).
