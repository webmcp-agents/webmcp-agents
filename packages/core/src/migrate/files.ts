/**
 * Which files the codemod reads, and the script parts of those that are not plain JS / TS: an Astro component's
 * frontmatter and `<script>`s, a Vue or Svelte component's `<script>`s, an MDX page's `import` / `export` lines.
 */
import type { MigrationIndex } from "./map";
import { type MigrationNote, migrateSource, type TypeScript } from "./source";

/** The files the codemod migrates, by extension. */
export const SOURCE_EXTENSIONS = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "astro", "vue", "svelte", "mdx"];

/** Folders never walked. */
export const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".git",
  ".next",
  ".turbo",
  ".vercel",
  ".output",
  ".astro",
  ".svelte-kit",
  ".nuxt",
  ".blume",
]);

/** A migrated file of any supported kind. */
export interface FileResult {
  code: string;
  changed: boolean;
  notes: MigrationNote[];
  packages: Set<string>;
}

/** The script ranges of a file: the whole of a JS / TS file, the script parts of the others. */
function segments(code: string, ext: string): [start: number, end: number][] {
  if (ext === "astro" || ext === "vue" || ext === "svelte") {
    const out: [number, number][] = [];
    if (ext === "astro") {
      const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code);
      if (front?.[1] !== undefined) {
        const start = code.indexOf(front[1]);
        out.push([start, start + front[1].length]);
      }
    }
    for (const m of code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
      const start = (m.index ?? 0) + m[0].indexOf(">") + 1;
      out.push([start, start + (m[1] ?? "").length]);
    }
    return out;
  }
  if (ext === "mdx") {
    // top-level ESM: runs of lines from an `import` / `export` line to its first blank line, outside code fences
    const out: [number, number][] = [];
    let fence = false;
    let start = -1;
    let pos = 0;
    for (const line of code.split("\n")) {
      const end = pos + line.length;
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      if (!fence && start === -1 && /^(import|export)\s/.test(line)) start = pos;
      if (start !== -1 && line.trim() === "") {
        out.push([start, pos]);
        start = -1;
      }
      pos = end + 1;
    }
    if (start !== -1) out.push([start, code.length]);
    return out;
  }
  return [[0, code.length]];
}

/** Migrates a file; line numbers in its notes are the file's own. */
export function migrateFile(ts: TypeScript, index: MigrationIndex, code: string, fileName: string): FileResult {
  const ext = fileName.split(".").pop() ?? "";
  const parts = segments(code, ext);
  const plain = parts.length === 1 && parts[0]?.[0] === 0 && parts[0][1] === code.length;
  const notes: MigrationNote[] = [];
  const packages = new Set<string>();
  let out = code;
  for (const [start, end] of [...parts].reverse()) {
    const part = code.slice(start, end);
    if (!part.includes("@webmcp-agents/")) continue;
    const result = migrateSource(ts, index, part, plain ? fileName : `${fileName}.tsx`);
    const offset = code.slice(0, start).split("\n").length - 1;
    for (const n of result.notes) notes.push({ ...n, line: n.line + offset });
    for (const p of result.packages) packages.add(p);
    out = out.slice(0, start) + result.code + out.slice(end);
  }
  notes.sort((a, b) => a.line - b.line);
  return { code: out, changed: out !== code, notes, packages };
}
