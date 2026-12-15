---
description: "Define a tool that runs on the server, with the server's access: registered with createWebMCPAgentServer({ tools }) and named by id in an agent's tools."
---

# `defineServerTool`

Define a tool that runs on the server, with the server's access: registered with
[`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)`({ tools })` and named by id in an agent's `tools`. Its
code never reaches the browser; its result reaches it sealed to the visitor's session, with a redacted `display` line.

## Import

```ts
import { defineServerTool } from "@webmcp-agents/server";
import type { ServerTool, ServerToolConfig, ServerToolContext } from "@webmcp-agents/server";
```

## Example

<include meta='title="server/refund-order.ts"'>/_examples/server/tools/refund-order.ts</include>

## Options

`defineServerTool(config)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | required | The tool's name for the model and in an agent's `tools`: 1 to 128 letters, digits, `_`, `.` or `-`. |
| `title` | `string` | the id read as words | How the chat names the call ("Check stock"). |
| `description` | `string` | required | What it does and answers, when to use it, what it needs first and what comes next: the model reads it ([Writing tool descriptions](../../concepts/tool-descriptions.mdx)). |
| `inputSchema` | `z.ZodType` | required | A zod schema for the input. The model is offered its JSON Schema; a call is checked against it before `execute`. |
| `execute` | `(input, { request, session }) => output` (or a promise) | required | Runs on the server, as the visitor: `request` carries their cookies, so authorize from it, never from the input. Return a string or any JSON value. A throw answers the model `Error [<code>]: <message>` (a `code` property on the error picks the code, default `failed`), logged redacted. |
| `display` | `(output) => string` | none: the chat shows "done" | The line the chat shows for a finished call: the only part of the output the browser can read, after the redactor. |
| `confirm` | `boolean` | `false` | Ask the person first: the call stops unrun, the chat shows its title and input with Confirm and Decline, and only the person's own click runs it, at the start of the next request, with the input the model gave. Use it for anything with an effect. |

`execute`'s second argument (`ServerToolContext`):

| Name | Type | Default | Description |
|---|---|---|---|
| `request` | `Request` | always set | The incoming request, the visitor's cookies included. |
| `session` | `{ id: string }` | set with sessions on | The visitor's session. |

## Returns

`ServerTool`: the config, frozen, with `kind: "server-tool"`, `confirm` as a boolean and `jsonSchema` (what the model
is offered). Pass it to `createWebMCPAgentServer({ tools })`.

## Notes

- It throws for a bad id, a missing description, a schema that is not zod, an `execute` that is not a function, or a
  schema with no JSON Schema form.
- A confirmed call can run again if the result of the request that ran it is lost: the server keeps no store. Make
  confirmed tools idempotent.
- With telemetry on, its span records the redacted input and the `display` line, never the result.
- On-device adapters skip server tool ids; realtime voice sessions don't get them.

## See also

- [Server tools](../../server/server-tools.mdx): the risk and the three defaults
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)
- [`defineWebAgent`](../core/agent/define-web-agent.md)
