---
description: "Where the agent server's limits count: one method over your own database or key-value store, so every instance shares the counts."
---

# `LimitStore`

Where the agent server's [limits](./create-web-mcp-agent-server.md#limits) count: one method over your own database or
key-value store, so every instance shares the counts. The default counts in the server's memory, one set per instance.

## Import

```ts
import type { AgentServerLimits, LimitHit, LimitStore } from "@webmcp-agents/server";
```

## Example

<include meta='title="limit-store.ts"'>/_examples/server/access/limit-store.ts</include>

Pass it as `createWebMCPAgentServer({ limits: { perMinute: 30, daily: 3000, store } })`.

## Options

A `LimitStore` has one method:

| Name | Type | Default | Description |
|---|---|---|---|
| `hit` | `(key: string, limit: number, windowMs: number) => LimitHit \| Promise<LimitHit>` | required | Count one request for `key` in the fixed window of `windowMs` that contains now, and answer `{ ok }`: `true` while the count is at most `limit`. Key the counter on the key and the window (`` `${key}:${Math.floor(Date.now() / windowMs)}` ``) and let it expire after `windowMs`. |

## Returns

`LimitHit`: `{ ok: boolean }`. `false` makes the server answer `429 rate_limited` with `Retry-After`.

Without a `store`, the server keeps fixed-window counts in its own memory, per instance: each serverless instance
counts on its own, a restart resets them, and the oldest keys are dropped past 10 000. Pass a `LimitStore` when
several instances must share the counts.

## Notes

- Keys are `<limit>:<who>`: `perMinute:<visitor>`, `perDay:<visitor>`, `perSession:<session id>`, `daily:site`. The
  visitor is the first `X-Forwarded-For` address, else `X-Real-IP`, else `unknown`.
- A store that throws lets the request through, logged once: an outage of the store never takes the chat down. Keep a
  spend limit at your model provider as the last guard.
- The telemetry relay never counts.

## See also

- [Access](../../server/access.mdx)
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)
