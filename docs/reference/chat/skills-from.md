---
description: "Reads a folder of Agent Skills (one sub-folder per skill, each with a SKILL.md) for the chat server."
---

# `skillsFrom`

Reads a folder of [agent skills](../../more/agent-skills.mdx): one sub-folder per skill, each with a `SKILL.md` in the Agent Skills format and, optionally, reference files. Use it to give [`createChatHandler`](./create-chat-handler.md) the skills that live in your repository.

## Import

```ts
import { skillsFrom } from "@webmcp-agents/chat/server";
import { MAX_REMOTE_BYTES, MAX_SKILLS, SERVER_TOOL_NAMES, SKILL_NAME } from "@webmcp-agents/chat/server";
import type { Skill, SkillsFromOptions } from "@webmcp-agents/chat/server";
import type { SkillSource, SkillSources } from "@webmcp-agents/chat/server";
```

## Example

The skills in `skills/`, next to the route.

<include meta='title="app/api/chat/route.ts"'>/_examples/shared/reference/chat/skills-from.ts</include>

## Options

`skillsFrom(dir, options?)`. `dir` is a path (relative to the working directory) or a `file:` URL.

| Name | Type | Default | Description |
|---|---|---|---|
| `only` | `readonly string[]` | every sub-folder with a `SKILL.md`, in name order | Read only these skills (folder names), in this order. |

## Returns

A `Skill[]`, read synchronously when called. Each `Skill` is frozen: `{ kind: "skill", name, description, content, files, source }`, where `content` is the `SKILL.md` body after its frontmatter, `files` maps each reference file's path inside the skill (`references/carriers.md`) to its text, and `source` is the `SKILL.md` path.

It throws a `TypeError` that names the file and the rule when a skill is invalid:

- the frontmatter is missing, not YAML, or not a mapping;
- `name` is missing, does not fit the format (1 to 64 lowercase letters, digits and hyphens, no hyphen at either end and no two in a row), or is not its folder's name;
- `description` is missing, empty, or longer than 1024 characters.

`createChatHandler` throws for a name used twice across all sources, and for more than 32 skills.

## Notes

- Files are read into memory with the skill, so a request never touches the file system. Left out: `scripts/` (nothing in a skill runs), hidden entries (`.env`, `.git`), symbolic links that point outside the skill, back up the tree, or to `scripts/` or a hidden file (every rule runs on a link's real path too), binary files, files over 256 KB. A skill holds at most 200 files.
- `allowed-tools` and the other optional frontmatter fields are read and ignored: a skill grants nothing.
- `SKILL_NAME` is the name rule as a regular expression: 1 to 64 lowercase letters, digits and hyphens, not starting
  or ending with a hyphen, no two in a row (`returns-policy`).
- `MAX_SKILLS` (32) is the most skills one handler holds, every source counted; `MAX_REMOTE_BYTES` (64 KB) is the
  longest `SKILL.md` or skill index a remote source may serve.
- `SkillSource` is anything `createChatHandler({ skills })` takes (a `Skill`, a remote skill, a remote index), and
  `SkillSources` the `skills` array as given, sources or lists of them.
- `SERVER_TOOL_NAMES` (`load_skill`, `read_skill_file`) are the tools the server answers itself: a page tool with one
  of these names is never offered or called.
- Node's `fs` is taken at call time (`process.getBuiltinModule`, Node 22.3+), so the server entry still loads where there is no file system; there, use [`defineSkill`](./define-skill.md).
- In a serverless function the folder must be in the bundle: Next.js `outputFileTracingIncludes`, Vercel `includeFiles`. See [Deploy](../../more/deploy.md).

## See also

- [Agent skills](../../more/agent-skills.mdx)
- [`defineSkill`](./define-skill.md), [`remoteSkill`](./remote-skill.md), [`remoteSkills`](./remote-skills.md)
- [`createChatHandler`](./create-chat-handler.md)'s `skills`
