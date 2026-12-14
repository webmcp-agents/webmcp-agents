---
description: "The agent server as a Node (req, res) handler, for Express, Fastify and NestJS: every route under the mount, responses streamed as they are produced."
---

# `toNodeHandler`

The agent server as a Node `(req, res)` handler, for Express, Fastify and NestJS: every route under the mount, with
responses streamed as they are produced. Fetch runtimes (Bun, Deno, Hono, Workers) don't need it: they call
`server.fetch`.

## Import

```ts
import { toNodeHandler } from "@webmcp-agents/chat/server";
import type { NodeHandler, NodeRequestLike, NodeResponseLike } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="server.ts"'>/_examples/server/express/server.ts</include>

## Options

`toNodeHandler(server)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `server` | `{ fetch(req: Request): Promise<Response> } \| ((req: Request) => Promise<Response>)` | required | What [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) returns, or any fetch-style handler. |

## Returns

`NodeHandler`: `(req, res, next?) => Promise<void>`. `req` and `res` are typed structurally (`NodeRequestLike`,
`NodeResponseLike`), so Node's own, Express's and Fastify's raw objects all fit. `next` is never called: every route
under the mount is the server's.

## Notes

- The URL is the request's full one: Express's `originalUrl` (mount path included) when it has one, the scheme and
  host from `X-Forwarded-Proto` / `X-Forwarded-Host` behind a proxy, else from the socket and `Host`.
- The body is read only when the server reads it. A body a parser already read (`express.json()`) is sent on as JSON.
- A failure of the bridge itself (a socket gone mid-stream) is logged with its message only and ends the response.
- It imports nothing from `node:`, so `/server` still loads on edge runtimes.
- Express 5: `app.use("/api/agents", handler)`. Fastify: its own scope with the parsers removed and `reply.hijack()`.

## See also

- [Mount it in your framework](../../server/frameworks.mdx)
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)
