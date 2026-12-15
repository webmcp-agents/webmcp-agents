/**
 * `skillsFrom(dir)`: every `<dir>/<name>/SKILL.md`, read synchronously when called, so an invalid skill throws while
 * the handler is being created (not on the first request). Node's `fs` is taken with `process.getBuiltinModule`: the
 * server entry imports no `node:` module, so it still loads in a runtime without a file system (use `defineSkill` there).
 *
 * Reference files are read into memory with the skill: a serverless function then needs no file access per request,
 * and nothing outside the skill folder can be reached later. Left out: `scripts/` (never read), hidden entries
 * (`.env`, `.git`), symbolic links that point outside the skill, to `scripts/` or a hidden file, or back up the tree,
 * binary files, and files over 256 KB.
 */
import type * as Fs from "node:fs";
import type * as Path from "node:path";
import { checkName, isScriptPath, parseSkillMarkdown, type Skill, skillError } from "./skill";

/** Largest reference file read into memory, in bytes. */
const MAX_FILE_BYTES = 256 * 1024;
/** Most reference files one skill may hold. */
const MAX_FILES = 200;

/** Options for `skillsFrom`. */
export interface SkillsFromOptions {
  /**
   * Read only these skills (folder names), in this order. Default: every folder under `dir` that holds a `SKILL.md`,
   * in name order.
   */
  only?: readonly string[];
}

interface NodeModules {
  fs: typeof Fs;
  path: typeof Path;
}

function nodeModules(): NodeModules {
  const get = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule;
  const fs = get?.("node:fs") as typeof Fs | undefined;
  const path = get?.("node:path") as typeof Path | undefined;
  if (!fs || !path) {
    throw new Error(
      "skillsFrom() reads a folder and needs Node's file system (Node 22.3+). In a runtime without one, define skills inline with defineSkill().",
    );
  }
  return { fs, path };
}

/** A relative POSIX path no skill file may have: hidden (any segment), under `scripts/`, or the `SKILL.md` itself. */
const leftOut = (rel: string): boolean => rel === "SKILL.md" || isScriptPath(rel) || rel.split("/").some((part) => part.startsWith("."));

/**
 * Every reference file of the skill at `root` (its real path), as text, by relative POSIX path. Every rule runs on both
 * the path the file is served under and the path it really has, so a link can't serve `scripts/` or a hidden file
 * under another name; a link to a folder the walk is already inside (the skill's root, an ancestor) is skipped.
 */
function readFiles({ fs, path }: NodeModules, root: string, source: string): Record<string, string> {
  const files: Record<string, string> = {};
  let count = 0;
  const walk = (dir: string, realDir: string, rel: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (leftOut(relPath)) continue;
      const full = path.join(dir, entry.name);
      let real: string;
      try {
        real = fs.realpathSync(full);
      } catch {
        continue; // a dangling link
      }
      // a link may point anywhere: only what resolves inside the skill is read, and by its real path's rules too
      if (real === root) continue;
      if (!real.startsWith(root + path.sep)) continue;
      const realRel = path.relative(root, real).split(path.sep).join("/");
      if (leftOut(realRel)) continue;
      const stat = fs.statSync(real);
      if (stat.isDirectory()) {
        // a link back up the tree (`a -> ..` inside the skill) would walk forever
        if (realDir === real || realDir.startsWith(real + path.sep)) continue;
        walk(full, real, relPath);
        continue;
      }
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
      const bytes = fs.readFileSync(real);
      if (bytes.includes(0)) continue; // binary: not something the model can read
      if (++count > MAX_FILES) throw skillError(source, `holds more than ${MAX_FILES} reference files.`);
      files[relPath] = bytes.toString("utf8");
    }
  };
  walk(root, root, "");
  return files;
}

/**
 * The skills in a folder: one sub-folder per skill, each with a `SKILL.md` (Agent Skills format) and, optionally,
 * reference files. Read when called; throws a `TypeError` naming the file and the rule when a skill is invalid (no
 * description, a bad name, a name that is not its folder's, a name used twice).
 *
 * In a serverless function the folder must be in the bundle: Next.js `outputFileTracingIncludes`, Vercel
 * `includeFiles`. Without a file system, use `defineSkill`.
 *
 * @example
 * createWebMCPAgentServer({ agents, skills: skillsFrom(new URL("../skills", import.meta.url).pathname) });
 */
export function skillsFrom(dir: string | URL, options: SkillsFromOptions = {}): Skill[] {
  const modules = nodeModules();
  const { fs, path } = modules;
  const folder = path.resolve(typeof dir === "string" ? dir : decodeURIComponent(dir.pathname));
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw new TypeError(`skillsFrom(${JSON.stringify(String(dir))}): no such folder (resolved to ${folder}).`);
  }
  const names =
    options.only ??
    fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((e) => !e.name.startsWith(".") && (e.isDirectory() || e.isSymbolicLink()))
      .map((e) => e.name)
      .filter((name) => fs.existsSync(path.join(folder, name, "SKILL.md")))
      .sort();
  const skills: Skill[] = [];
  const seen = new Map<string, string>();
  for (const dirName of names) {
    const file = path.join(folder, dirName, "SKILL.md");
    if (!fs.existsSync(file)) throw new TypeError(`skillsFrom(): ${file} does not exist.`);
    const root = fs.realpathSync(path.join(folder, dirName));
    const parsed = parseSkillMarkdown(fs.readFileSync(file, "utf8"), file);
    checkName(parsed.name, file);
    if (parsed.name !== dirName) {
      throw skillError(file, `its name "${parsed.name}" must match its folder "${dirName}" (the Agent Skills format's rule).`);
    }
    const twice = seen.get(parsed.name);
    if (twice) throw skillError(file, `the name "${parsed.name}" is already used by ${twice}: every skill needs its own name.`);
    seen.set(parsed.name, file);
    skills.push(
      Object.freeze({
        kind: "skill" as const,
        name: parsed.name,
        description: parsed.description,
        content: parsed.content,
        files: Object.freeze(readFiles(modules, root, file)),
        source: file,
      }),
    );
  }
  return skills;
}
