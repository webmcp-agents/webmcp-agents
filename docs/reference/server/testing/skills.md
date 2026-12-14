---
description: "Test agent skills: script a skill load, write a SKILL.md, serve remote skills from a stubbed origin."
---

# `loadSkill, readSkillFile, skillMarkdown, mockSkillOrigin`

Helpers for tests of [agent skills](../../../more/agent-skills.mdx). `loadSkill` and `readSkillFile` are model steps for [`mockModel`](./mock-model.md) and [`mockChatServer`](./mock-chat-server.md): the handler answers them itself, in the same response. `skillMarkdown` writes a `SKILL.md`. `mockSkillOrigin` is a fake `https` origin for `remoteSkill` and [`remoteSkills`](../remote-skills.md).

## Import

```ts
import {
  loadSkill, mockSkillOrigin, readSkillFile, skillMarkdown,
} from "@webmcp-agents/server/testing";
import type {
  MockSkillOrigin, SkillOriginAnswer, SkillOriginRequest,
} from "@webmcp-agents/server/testing";
```

## Example

<include meta='title="skills.test.ts"'>/_examples/testing/skills.test.ts</include>

## Options

`loadSkill(name, options?)`, `readSkillFile(name, path, options?)`: `name` is the skill's name, `path` a file's path inside it (`references/carriers.md`).

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | generated | The call's id, to find its `tool-result` in [`readChatStream`](./server-requests.md)'s parts. |

`skillMarkdown(name, description, content, extra?)`: `extra` adds frontmatter keys (`{ "allowed-tools": "checkout" }`).

`mockSkillOrigin(paths?, options?)`: `paths` maps a path (`/returns-policy/SKILL.md`) to its answer (a `SkillOriginAnswer`): a string (served with an `ETag`, and `304` when the request sends that ETag back), `{ status, body?, headers? }`, `"network-error"` (the fetch rejects) or `"hang"` (no answer: the server's 5 s timeout fires). Unknown paths answer `404`.

| Name | Type | Default | Description |
|---|---|---|---|
| `origin` | `string` | `https://skills.test` | The origin the paths are served from. |

## Returns

`loadSkill`, `readSkillFile`: a step (`StepInput`), a `load_skill` or `read_skill_file` tool call. `skillMarkdown`: the file's text, frontmatter first. `mockSkillOrigin`: a `MockSkillOrigin`:

- `origin`: the origin.
- `fetch`: give it to `remoteSkill(url, { fetch })` or `remoteSkills(origin, { fetch })`.
- `requests`: every request, in order, a `SkillOriginRequest`: its `url`, lowercase `headers` (`if-none-match`, `if-modified-since`) and `redirect`.
- `url(path)`: `origin + path`.
- `set(path, answer)`: change what a path answers from now on (a skill that changes, an origin that goes down).
- `integrity(text)`: the `sha256-<base64>` of `text`, to pin it.

## Notes

A skill call's answer reaches the browser as a stub (`Loaded the skill "<name>".`), never the skill's text: assert on the raw response (`res.clone().text()`) to check it, and on `model.calls[n].prompt` for what the model read.

## See also

- [Agent skills](../../../more/agent-skills.mdx)
- [`createWebMCPAgentServer`](/reference/server/create-web-mcp-agent-server)
- [`mockModel`](./mock-model.md)
