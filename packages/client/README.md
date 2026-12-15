# @webmcp-agents/client

The browser side of WebMCP agents: everything that runs in the page. Each feature is its own entry, so a page ships
only what it imports.

```sh
pnpm add @webmcp-agents/client @webmcp-agents/core
```

| Entry | What it gives you |
| --- | --- |
| `@webmcp-agents/client` | Headless: `onAgentRun`, the chat's session state, the protocol types |
| `@webmcp-agents/client/react` | `<WebAgentsProvider>`, `useWebTool` and the other hooks |
| `@webmcp-agents/client/chat` | `<AgentChat>`, `useAgentChat`, `useWebAgent`, themes and messages, every locale, the voice controls |
| `@webmcp-agents/client/ui` | The chat's UI catalog (`ask_*`, `show_*`) |
| `@webmcp-agents/client/themes/dga` | The DGA theme preset |
| `@webmcp-agents/client/chat.css` | The chat's stylesheet |
| `@webmcp-agents/client/tools` | Common page tools: time, location, page, navigation, theme |
| `@webmcp-agents/client/voice` | Dictation, read-aloud and voice mode on the app's endpoints or the browser's own |
| `@webmcp-agents/client/voice/local` | On-device speech (transformers.js and onnxruntime-web, optional peers) |
| `@webmcp-agents/client/voice/realtime` | Voice mode on a hosted speech-to-speech model |
| `@webmcp-agents/client/local` | An on-device model for the chat's `llm` (`createLocalLLM`) |
| `@webmcp-agents/client/telemetry` | `observeAgents`, `<ObserveAgents>`, `withAgentSpan` |
| `@webmcp-agents/client/telemetry/semconv` | The span names and attribute keys |
| `@webmcp-agents/client/devtools` | The devtools panel and its TanStack Devtools plugin |
| `@webmcp-agents/client/testing` | Vitest helpers for agents and the chat: `mockAdapter`, `renderChat`, `recordRuns`, voice mocks |

Agents are defined once with `defineWebAgent` from `@webmcp-agents/core/agent`, shared by the page and the server. The
server is `@webmcp-agents/server`.

## Writing tool descriptions

A model picks a tool, and the order of calls, from its description alone (`description` on a tool, `tooldescription` on
a form). Say, in one or two sentences each and in this order:

1. what it does and what it answers;
2. when to use it ("Use after open_product");
3. what it needs first, when another tool has to run before it or it only exists on some page;
4. what comes next ("Next: open_cart or checkout").

Parameters say where a value comes from, with an example: `.describe('The slug as search_products lists it, e.g.
"ocean-tee"')`, not "the product". Errors say how to fix the call:
`throw new WebToolError("invalid_input", 'No product "x". Try search_products.')`. Tell the agent to ask for what the
person did not give rather than invent it. Full guide:
[Writing tool descriptions](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/concepts/tool-descriptions.mdx).

Docs: <https://webmcp-agents.dev/docs>.
