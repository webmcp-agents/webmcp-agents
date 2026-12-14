---
description: "A Vite plugin that serves your production agent server file in vite dev, on the dev server's own origin, reloaded on every edit."
---

# `webMCPAgents`

A Vite plugin that serves your production agent server file in `vite dev`, on the dev server's own origin, reloaded on
every edit: the same agents, tools, skills and models as the deployed endpoint, because it is the same file.

## Import

```ts
import { webMCPAgents } from "@webmcp-agents/chat/vite";
import type { WebMCPAgentsOptions } from "@webmcp-agents/chat/vite";
```

## Example

<include meta='title="vite.config.ts"'>/_examples/shared/reference/chat/web-mcp-agents.ts</include>

## Options

`webMCPAgents(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `entry` | `string` | required | The production server file, relative to the Vite root. Its default export is the [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) server (or anything with `fetch`, a default function, or `GET` / `POST` exports). Its place under `api/` is the mount path (`./api/agents/[...path].ts` serves `/api/agents`); a file outside `api/` is mounted at `/api/agents`. |

## Returns

A Vite `Plugin`, applied in `vite dev` only (`apply: "serve"`).

## Notes

- The file is loaded with Vite's SSR loader on every request: an edit to it, or to anything it imports, is live on
  the next request, with no restart.
- Keys come from the project's `.env` files, server-side only: every variable not prefixed `VITE_` is put in the dev
  process's `process.env` (a value already set there wins), where the server file reads it as in production.
- The dev server refuses to start when a `VITE_*` variable is named like a secret (`*_API_KEY`, `*_SECRET`,
  `*_TOKEN`): Vite inlines every `VITE_` variable into the browser bundle.
- Without `WEB_AGENTS_SESSION_SECRET`, a random one is set for the dev process, so sessions survive an edit of the file.
- Once the dev server is up, the server's model ids are checked against their providers' lists: a warning, never a
  refusal.
- A backend that already serves the route needs no plugin: proxy `/api` to it ([Inside an existing backend](../../server/existing-backend.mdx)).
- `webAgentsChatDev` still serves the older `/api/chat` endpoints.

## See also

- [The agent server](../../server/index.mdx)
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)
