---
description: "Registers the skills a site publishes in its well-known agent-skills index, each checked against its digest."
---

# `remoteSkills`

Registers the [skills](../../more/agent-skills.mdx) a site publishes at `<origin>/.well-known/agent-skills/index.json`. Each listed `SKILL.md` is fetched by the chat server and checked against the digest the index gives. Use it when a site publishes its own skills for agents.

## Import

```ts
import { remoteSkills, SKILL_INDEX_PATH } from "@webmcp-agents/chat/server";
import type { RemoteSkillIndex, RemoteSkillsOptions } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="app/api/chat/route.ts"'>/_examples/shared/reference/chat/remote-skills.ts</include>

## Options

`remoteSkills(origin, options?)`. `origin` must be `https:`; only its origin is used.

| Name | Type | Default | Description |
|---|---|---|---|
| `only` | `readonly string[]` | all | Take only these skills from the index. These names are known when the handler is created, so an agent's `skills` may name them. Without `only`, the index's skills reach only agents without a `skills` list: an agent that names one throws when the handler is created, since its name can't be known before the index is read. |
| `revalidate` | `number` | `3600` | Seconds between revalidations of the index and of each skill, at least `60`. |
| `fetch` | `typeof fetch` | the global `fetch` | The `fetch` to use. |

## Returns

A frozen `RemoteSkillIndex`: `{ kind: "remote-skills", origin, url, only?, revalidate, fetch? }`. Pass it to [`createChatHandler`](./create-chat-handler.md)'s `skills`.

## Notes

- The index is JSON with a `skills` list; each entry has `name`, `url` (relative to the index, same origin) and `digest` (`sha256:<hex>`, `sha256-<base64>` or hex), and optionally `type` and `description`. The listed description is not used: the fetched file's frontmatter is.
- Skipped, and logged once: an entry of type `archive` (or a `.zip` / `.tar.gz` URL: only single-file skills are read), an unknown type, another origin, a missing or malformed digest, an invalid name, a name another source already has, and every entry past the handler's 32 skills.
- A skill whose file does not match its digest is left out; the others are used. Each listed skill is otherwise fetched, cached and revalidated like a [`remoteSkill`](./remote-skill.md) pinned by that digest.

## See also

- [Remote skills](../../security/remote-skills.md)
- [`remoteSkill`](./remote-skill.md)
