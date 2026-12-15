---
description: "Defines an agent skill inline, for runtimes without a file system or skills built in code."
---

# `defineSkill`

Defines an [agent skill](../../more/agent-skills.mdx) inline: the same thing a `SKILL.md` holds, as an object. Use it where there is no file system (an edge function), or for a skill built in code.

## Import

```ts
import { defineSkill } from "@webmcp-agents/server";
import type { Skill, SkillDefinition } from "@webmcp-agents/server";
```

## Example

<include meta='title="app/api/agents/[[...path]]/route.ts"'>/_examples/shared/reference/server/define-skill.ts</include>

## Options

`defineSkill(definition)` takes a `SkillDefinition`:

| Name | Type | Default | Description |
|---|---|---|---|
| `name` | `string` | required | 1 to 64 lowercase letters, digits and hyphens, no hyphen at either end and no two in a row (`"returns-policy"`). Agents name the skill by it and the model loads it by it. |
| `description` | `string` | required | What the skill is for and when to load it, at most 1024 characters. Listed to the model on every request: it is how the model decides to load the skill. |
| `content` | `string` | required | The instructions, in Markdown: what a `SKILL.md` holds after its frontmatter. The model reads it when it loads the skill. |
| `files` | `Readonly<Record<string, string>>` | none | Reference files by relative path (`{ "references/chart.md": "…" }`), read one at a time with `read_skill_file`. Paths stay inside the skill; a path under `scripts/` throws. |

## Returns

A frozen `Skill`: `{ kind: "skill", name, description, content, files, source }`, with `source` `defineSkill("<name>")`. Pass it to [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md)'s `skills`.

It throws a `TypeError` naming the skill and the rule for a bad name, a missing or long description, empty content, or a file path that is absolute, has a `..` segment, or is under `scripts/`.

## See also

- [Agent skills](../../more/agent-skills.mdx)
- [`skillsFrom`](./skills-from.md), the same from a folder
