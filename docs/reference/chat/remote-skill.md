---
description: "A skill the chat server fetches from an https URL, once, checks, and revalidates in the background."
---

# `remoteSkill`

A [skill](../../more/agent-skills.mdx) the chat server fetches from a URL: one `SKILL.md` over `https`, fetched on first use, checked, kept in memory and revalidated in the background. Use it for a skill another team publishes. Pin it with `integrity`; see [Remote skills](../../security/remote-skills.md).

## Import

```ts
import { remoteSkill } from "@webmcp-agents/chat/server";
import type { RemoteSkill, RemoteSkillOptions } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="app/api/chat/route.ts"'>/_examples/shared/reference/chat/remote-skill.ts</include>

## Options

`remoteSkill(url, options?)`. `url` must be `https:`.

| Name | Type | Default | Description |
|---|---|---|---|
| `name` | `string` | the folder in the URL (`…/<name>/SKILL.md`) | The skill's name. Agents name it before it is fetched, so it is known up front; the fetched file's frontmatter must say the same name, or the skill is left out. |
| `integrity` | `string` | none | The `SKILL.md`'s SHA-256, `sha256-<base64>` (as in Subresource Integrity) or hex. A file that hashes differently is left out. Without it the skill is used, and the server logs once the digest and the line to paste. |
| `revalidate` | `number` | `3600` | Seconds between revalidations, at least `60`. A revalidation runs in the background and never delays a request. |
| `fetch` | `typeof fetch` | the global `fetch` | The `fetch` to use: a proxy, or a test's stub ([`mockSkillOrigin`](../testing/README.md)). |

## Returns

A frozen `RemoteSkill`: `{ kind: "remote-skill", url, name, integrity?, revalidate, fetch? }`, pure data. Pass it to [`createChatHandler`](./create-chat-handler.md)'s `skills`; each handler keeps its own copy and fetch state.

It throws a `TypeError` for a URL that is not `https` (or carries credentials), a URL without `/<name>/SKILL.md` and no `name`, an invalid name, a malformed `integrity`, or a `revalidate` under 60.

## Notes

- The first request after the server starts waits for the fetch (requests that arrive meanwhile wait on the same one). Later requests use the copy in memory; after `revalidate` seconds a request starts a revalidation in the background (with the origin's `ETag` and `Last-Modified`) through the host's `waitUntil` where it has one.
- Left out, and logged with the URL: a redirect to another origin (redirects within the origin are followed, at most three), more than 5 s, more than 64 KB, an HTTP error, a file that does not parse as a skill, a different name, a digest mismatch. Requests still succeed.
- A failed revalidation keeps the last good copy and waits a whole `revalidate` interval before the next try. A failed first fetch is retried after 60 s.
- A remote skill is its `SKILL.md` only: it lists no files when loaded, and `read_skill_file` answers that it has no such file.

## See also

- [Remote skills](../../security/remote-skills.md)
- [`remoteSkills`](./remote-skills.md), a site's published index
- [Agent skills](../../more/agent-skills.mdx)
