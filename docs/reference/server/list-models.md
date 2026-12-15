---
description: "The model ids a provider key can use, read from the provider's own list, for the agent server's models."
---

# `listModels`

The model ids a provider key can use, read from the provider's own list, each in `<provider>/<id>` form: ready for
`WEB_AGENTS_MODEL`, and, without the prefix, for a `model` in the agent server's `models`
(`{ provider: "groq", model: "openai/gpt-oss-120b" }`). Use it on the server when you don't know the exact id a
provider wants, such as HUMAIN Node's, whose list depends on your key.

## Import

```ts
import { listModels } from "@webmcp-agents/server";
```

## Example

<include meta='title="list-models.ts"'>/_examples/shared/reference/chat/list-models.ts</include>

## Options

`listModels(provider, env)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `provider` | `"groq" \| "humain" \| string` | required | The provider's prefix. Case and surrounding spaces are ignored. `groq` and `humain` have a list in this release; any other prefix rejects. |
| `env` | `Record<string, string \| undefined>` | required | Where the provider's key is read (`GROQ_API_KEY`, `HUMAIN_NODE_API_KEY`): `process.env` on Node, your runtime's own env elsewhere. The key goes only to that provider. |

## Returns

`Promise<string[]>`: every id the key can use, prefixed (`["groq/openai/gpt-oss-120b", …]`). It rejects with a readable
error for an unknown provider (naming the known ones), a provider with no list in this release, a key that is not set,
or a list that can't be read.

## Notes

- The list is cached for 10 minutes per provider and key; the agent server's own model check reads the same cache.
- A slow list is given up after 5 seconds.
- Server side only: it needs the provider key. Never call it from the page.
- An id not in the list still works: the agent server logs a hint with the closest ids and sends the request anyway.

## See also

- [Add the chat](../../build/add-the-chat.mdx#finding-a-model-id), the page that teaches it
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md#models), whose `models` take these ids
