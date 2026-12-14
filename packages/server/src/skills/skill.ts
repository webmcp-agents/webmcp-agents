/**
 * The one shape every skill source ends in, and the Agent Skills format's rules: a `SKILL.md` is YAML frontmatter
 * (`name`, `description`, optional `license`, `compatibility`, `metadata`, `allowed-tools`) followed by Markdown. The
 * frontmatter is parsed with `yaml`: folded (`>`) and quoted descriptions are common, and a hand parser gets them wrong.
 *
 * A skill is text only. `allowed-tools` is read and ignored: nothing in a skill grants a tool or skips a confirmation.
 */
import { parse as parseYaml } from "yaml";
import { SKILL_NAME } from "@webmcp-agents/core/internal";

export { SKILL_NAME };

/** A skill's description: what it is for and when to load it (the model reads it in the prompt). */
export const MAX_DESCRIPTION = 1024;
/** Skills one handler may hold, every source counted (a remote index included). */
export const MAX_SKILLS = 32;

/**
 * A skill whose text is in memory: from a folder (`skillsFrom`) or inline (`defineSkill`). Pass it to
 * `createWebMCPAgentServer({ skills })`.
 */
export interface Skill {
  readonly kind: "skill";
  /** The skill's name (`returns-policy`): what agents name and the model loads. */
  readonly name: string;
  /** When to use it, from its frontmatter: listed to the model, one line per skill. */
  readonly description: string;
  /** The body: `SKILL.md` after its frontmatter. Reaches the model only when it loads the skill. */
  readonly content: string;
  /**
   * Reference files by path inside the skill (`references/carriers.md`), as text: read one at a time with
   * `read_skill_file`. Never anything under `scripts/`.
   */
  readonly files: Readonly<Record<string, string>>;
  /** Where it came from, for error messages: the `SKILL.md` path, or `defineSkill("<name>")`. */
  readonly source: string;
}

/** What `defineSkill` takes. */
export interface SkillDefinition {
  /** 1 to 64 lowercase letters, digits and hyphens (`returns-policy`). */
  name: string;
  /** What the skill is for and when to load it, at most 1024 characters. The model chooses skills by it. */
  description: string;
  /** The instructions: Markdown, what a `SKILL.md` holds after its frontmatter. */
  content: string;
  /**
   * Reference files by relative path (`{ "references/carriers.md": "…" }`), read on demand with `read_skill_file`.
   * Paths stay inside the skill; `scripts/` is refused (nothing in a skill runs). Default none.
   */
  files?: Readonly<Record<string, string>>;
}

/** The parts of a `SKILL.md`. */
export interface ParsedSkill {
  name: string;
  description: string;
  content: string;
}

/** A `TypeError` naming the skill (its file or definition) and the rule it breaks. */
export const skillError = (source: string, message: string): TypeError => new TypeError(`Skill ${source}: ${message}`);

/** Check a skill's name against the format; throws naming the skill and the rule. */
export function checkName(name: unknown, source: string): string {
  if (typeof name !== "string" || !name) throw skillError(source, 'needs a "name" in its frontmatter (e.g. name: returns-policy).');
  if (!SKILL_NAME.test(name)) {
    throw skillError(
      source,
      `the name ${JSON.stringify(name)} does not fit the Agent Skills format: 1 to 64 lowercase letters, digits and hyphens, no hyphen at either end and no two in a row (e.g. returns-policy).`,
    );
  }
  return name;
}

/** Check a skill's description; throws naming the skill and the rule. */
export function checkDescription(description: unknown, source: string): string {
  if (typeof description !== "string" || !description.trim()) {
    throw skillError(source, 'needs a "description" in its frontmatter: what the skill is for and when to load it.');
  }
  const text = description.trim();
  if (text.length > MAX_DESCRIPTION)
    throw skillError(source, `its description is ${text.length} characters; the limit is ${MAX_DESCRIPTION}.`);
  return text;
}

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Parse a `SKILL.md`: the frontmatter's `name` and `description` (checked), the body as `content`. `allowed-tools` and
 * the other optional fields are accepted and ignored. Throws a `TypeError` naming `source` and what is wrong.
 */
export function parseSkillMarkdown(markdown: string, source: string): ParsedSkill {
  const match = FRONTMATTER.exec(markdown);
  if (!match) throw skillError(source, "must start with YAML frontmatter between --- lines (name and description).");
  let data: unknown;
  try {
    data = parseYaml(match[1]!);
  } catch (err) {
    throw skillError(source, `its frontmatter is not valid YAML: ${(err as Error).message.split("\n")[0]}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw skillError(source, "its frontmatter must be a YAML mapping.");
  const fields = data as Record<string, unknown>;
  return {
    name: checkName(fields.name, source),
    description: checkDescription(fields.description, source),
    content: markdown.slice(match[0].length).trim(),
  };
}

/**
 * A path inside a skill, normalized (`./references/a.md` → `references/a.md`), or `undefined` when it is not one: empty,
 * absolute (`/x`, `C:\x`), with a backslash, a NUL, or a `..` segment.
 */
export function skillPath(path: unknown): string | undefined {
  if (typeof path !== "string") return undefined;
  const trimmed = path.trim();
  if (!trimmed || trimmed.length > 512 || trimmed.includes("\0") || trimmed.includes("\\")) return undefined;
  if (trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed) || /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return undefined;
  const segments = trimmed.split("/").filter((s) => s !== "" && s !== ".");
  if (!segments.length || segments.some((s) => s === "..")) return undefined;
  return segments.join("/");
}

/** True for a path under the skill's `scripts/` folder: never read, never run. */
export const isScriptPath = (path: string): boolean => path === "scripts" || path.startsWith("scripts/");

/**
 * Define a skill inline, for runtimes without a file system (edge functions) or skills built in code. Validates like
 * a `SKILL.md`: throws a `TypeError` naming the skill and the rule.
 *
 * @example
 * const returns = defineSkill({
 *   name: "returns-policy",
 *   description: "Returns and refunds: windows, conditions, how to start one. Load it before answering a returns question.",
 *   content: "Items can be returned within 30 days…",
 * });
 * createWebMCPAgentServer({ agents, skills: [returns] });
 */
export function defineSkill(definition: SkillDefinition): Skill {
  const label = `defineSkill(${JSON.stringify(definition?.name ?? "")})`;
  if (!definition || typeof definition !== "object") throw new TypeError("defineSkill() takes { name, description, content, files? }.");
  const name = checkName(definition.name, label);
  const description = checkDescription(definition.description, label);
  if (typeof definition.content !== "string" || !definition.content.trim()) {
    throw skillError(label, "needs content: the instructions the model reads when it loads the skill.");
  }
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(definition.files ?? {})) {
    const clean = skillPath(path);
    if (!clean) throw skillError(label, `the file path ${JSON.stringify(path)} must be relative and stay inside the skill.`);
    if (isScriptPath(clean)) throw skillError(label, `${JSON.stringify(path)} is under scripts/: scripts are never read or run.`);
    if (typeof text !== "string") throw skillError(label, `the file ${JSON.stringify(path)} must be text.`);
    files[clean] = text;
  }
  return Object.freeze({
    kind: "skill",
    name,
    description,
    content: definition.content.trim(),
    files: Object.freeze(files),
    source: label,
  });
}
