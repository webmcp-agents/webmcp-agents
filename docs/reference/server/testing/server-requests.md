---
description: "Build agent-server chat requests, read the streamed answer, carry a session."
---

# `chatRequest, readChatStream, withSession`

Three helpers for tests of `createWebMCPAgentServer`: `chatRequest` builds a chat request as the page sends it, `readChatStream` reads the answer to the end, and `withSession` starts a session the way the page does.

## Import

```ts
import { chatRequest, readChatStream, withSession } from "@webmcp-agents/server/testing";
```

## Example

```ts
const send = await withSession(server.fetch);
const req = chatRequest({ messages: ["hi"], tools: ["add_to_cart"] });
const parts = await readChatStream(await send(req));
expect(parts).toContainEqual(
  expect.objectContaining({ type: "tool-call", name: "add_to_cart" }),
);
```

## Options

`chatRequest(body, options?)`: `body.messages` takes strings (user messages) or `AgentMessage`s, `body.tools` names or descriptors; anything else in `body` is sent as is.

| Name | Type | Default | Description |
|---|---|---|---|
| `origin` | `string` | none | The `Origin` header: another site's gets `403`. |
| `headers` | `Record<string, string>` | none | More headers. |
| `url` | `string` | `http://localhost/api/agents/chat` | The URL. |

## Returns

`chatRequest`: a `Request`. `readChatStream`: the parts (`text-delta`, `reasoning`, `tool-call`, `tool-result` and `tool-error` for a call the server answered itself, such as a skill load, `error`, `finish`, else `other`), each with its raw chunk; it rejects with a sentence for a non-stream answer. `withSession`: a `send(req)` that carries the cookie.

### Also exported

- `CHAT_URL`: `"http://localhost/api/agents/chat"`, the default URL of a `chatRequest`.
- `ChatRequestBody`: what `chatRequest` puts in the body.
- `ChatStreamPart`: one part of the answer, as `readChatStream` returns it.
- `ChatHandler`: `(req: Request) => Response | Promise<Response>`, what `withSession` wraps.

## See also

- [`mockModel`](./mock-model.md)
- [Security: sessions](../../../security/sessions.mdx)
