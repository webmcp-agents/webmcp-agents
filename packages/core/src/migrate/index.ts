#!/usr/bin/env node
/**
 * `webmcp-agents-migrate`: moves an app from the 0.8 packages (`@webmcp-agents/react`, `chat`, `voice`, …) to `core`,
 * `client` and `server` (R-PKG-9, D23). It rewrites import paths, renamed exports and package.json dependencies from
 * `scripts/migration/map.json`, and lists what it cannot rewrite with the migration page's section for each.
 *
 *   npx webmcp-agents-migrate [paths…]           a dry run: prints the diff and the list, changes nothing
 *   npx webmcp-agents-migrate --write [paths…]   writes the changes
 *
 * It parses with the project's own `typescript` package (a TypeScript or JavaScript project has it, or can add it for
 * the run), so the published package carries no parser.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { unifiedDiff } from "./diff";
import { type FileResult, migrateFile, SKIPPED_DIRS, SOURCE_EXTENSIONS } from "./files";
import { indexMap } from "./map";
import { migratePackageJson } from "./package-json";
import type { MigrationNote, TypeScript } from "./source";

const HELP = `Usage: webmcp-agents-migrate [--write] [--quiet] [paths…]

Moves imports of @webmcp-agents/react, chat, voice, local-agent, telemetry, devtools, tools,
testing and polyfill to @webmcp-agents/core, client and server, and updates package.json.

  --write      write the changes (without it: a dry run that prints the diff)
  --quiet      no diff, only the summary and what needs a hand
  paths        files or folders (default: the current folder)`;

function loadTypeScript(cwd: string): TypeScript {
  for (const from of [join(cwd, "package.json"), import.meta.url]) {
    try {
      return createRequire(from)("typescript") as TypeScript;
    } catch {
      // try the next place
    }
  }
  throw new Error("webmcp-agents-migrate needs the typescript package: install it in the project (npm i -D typescript) and run it again.");
}

function walk(path: string, out: string[]): void {
  const stat = statSync(path);
  if (stat.isFile()) {
    out.push(path);
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) walk(join(path, entry.name), out);
    } else if (entry.isFile() && (entry.name === "package.json" || SOURCE_EXTENSIONS.includes(entry.name.split(".").pop() ?? ""))) {
      out.push(join(path, entry.name));
    }
  }
}

/** The closest folder at or above `file` with a package.json among `owners`. */
function ownerOf(file: string, owners: Set<string>): string | undefined {
  let dir = dirname(file);
  for (;;) {
    if (owners.has(dir)) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

function main(argv: string[]): number {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(HELP);
    return 0;
  }
  const write = argv.includes("--write");
  const quiet = argv.includes("--quiet");
  const unknown = argv.filter((a) => a.startsWith("-") && !["--write", "--dry-run", "--quiet"].includes(a));
  if (unknown.length) {
    console.error(`Unknown option ${unknown.join(", ")}.\n\n${HELP}`);
    return 2;
  }
  const cwd = process.cwd();
  const roots = argv.filter((a) => !a.startsWith("-")).map((p) => resolve(cwd, p));
  const ts = loadTypeScript(cwd);
  const index = indexMap();
  const version = (createRequire(import.meta.url)("../../package.json") as { version: string }).version;

  const files: string[] = [];
  for (const root of roots.length ? roots : [cwd]) walk(root, files);
  const manifests = files.filter((f) => f.endsWith("package.json"));
  const owners = new Set(manifests.map((f) => dirname(f)));
  const used = new Map<string, Set<string>>();
  const results = new Map<string, FileResult>();
  const notes: (MigrationNote & { file: string })[] = [];

  // ---------- 1. sources ----------
  for (const file of files) {
    if (file.endsWith("package.json")) continue;
    const code = readFileSync(file, "utf8");
    if (!code.includes("@webmcp-agents/")) continue;
    const result = migrateFile(ts, index, code, file);
    results.set(file, result);
    for (const n of result.notes) notes.push({ ...n, file });
    const owner = ownerOf(file, owners);
    if (owner) {
      const set = used.get(owner) ?? new Set<string>();
      for (const p of result.packages) set.add(p);
      used.set(owner, set);
    }
  }

  // ---------- 2. package.json ----------
  const changes: { file: string; before: string; after: string }[] = [];
  for (const [file, result] of results) {
    if (result.changed) changes.push({ file, before: readFileSync(file, "utf8"), after: result.code });
  }
  for (const file of manifests) {
    const before = readFileSync(file, "utf8");
    const result = migratePackageJson(index, before, used.get(dirname(file)) ?? new Set(), version);
    if (result.changed) changes.push({ file, before, after: result.text });
  }

  // ---------- 3. report ----------
  changes.sort((a, b) => a.file.localeCompare(b.file));
  for (const change of changes) {
    if (write) writeFileSync(change.file, change.after);
    else if (!quiet) console.log(unifiedDiff(relative(cwd, change.file), change.before, change.after));
  }
  const verb = write ? "Changed" : "Would change";
  console.log(`\n${verb} ${changes.length} file${changes.length === 1 ? "" : "s"}.`);
  if (notes.length) {
    console.log(`\n${notes.length} import${notes.length === 1 ? "" : "s"} to change by hand (left as they are):\n`);
    for (const n of notes) console.log(`${relative(cwd, n.file)}:${n.line}  ${n.name} (${n.from})\n  ${n.use}\n  ${n.docs}\n`);
  }
  if (!write && changes.length) console.log("Run again with --write to apply.");
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
