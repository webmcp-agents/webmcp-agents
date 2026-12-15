---
description: "An in-memory agent server on a scripted model, for testing a chat or agent.invoke with no server."
---

# `mockChatServer`

A fake agent server: the real [`createWebMCPAgentServer`](../create-web-mcp-agent-server.md) on
[`mockModel(steps)`](./mock-model.md), behind a `fetch` with a cookie jar. `provide()` makes it the page's agent server,
so `<AgentChat>` and `agent.invoke` talk to it with no network; `client` is its agent-server client for a direct request.

## Import

```ts
import { mockChatServer } from "@webmcp-agents/server/testing";
import { text, toolCall } from "@webmcp-agents/client/testing";
```

## Example

```ts
const server = mockChatServer({
  steps: [toolCall("add_to_cart", { qty: 1 }), text("Added.")],
  session: true,
});
const release = server.provide();
server.respondOnce({ status: 429, headers: { "retry-after": "30" } });
// … render <AgentChat> or call agent.invoke …
expect(server.requests.filter((r) => r.method === "POST")).toHaveLength(2);
release();
```

## Options

`mockChatServer(options)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `steps` | `StepInput[]` | required | The model's steps, one per request (the last repeats). |
| `session` | `boolean` | `false` | Require a session, as the agent server does by default: the manifest's `GET` starts it. |
| `skills` | `SkillSources` | none | The server's skills, as `createWebMCPAgentServer({ skills })`: a script's [`loadSkill`](./skills.md) step is answered on the server, and the page sees the stub. |
| `models` | `readonly string[]` | `["default"]` | The server's model names, the default first, each playing `steps` (a chat's `model` switcher picks among them). |
| `server` | `AgentServerOptions` without `models`, `skills`, `session` | none | Any other `createWebMCPAgentServer` option (`agents`, `tools`, `telemetry`, `before`…). |
| `endpoint` | `string` | `"/api/agents"` | The server's base path. |

## Returns

A `MockChatServer`: `fetch`, `requests` (method, url, headers as the server saw them, parsed body),
`respondOnce(response)`, which answers the next request instead of the server, once, `client` (an agent-server client
on `fetch`) and `provide()`, which makes `client` the page's agent server and returns the function that undoes it.

## Notes

Needs `@webmcp-agents/client/chat` and `ai`, loaded on the first request.

### Types

- `MockChatServerRequest`: a request the server received.
- `CannedResponse`: a canned answer for `respondOnce`.

## See also

- [`mockModel`](./mock-model.md)
- [`createWebMCPAgentServer`](../create-web-mcp-agent-server.md)
