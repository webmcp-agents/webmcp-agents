#!/usr/bin/env node
// Docs sweep for add-voice-hitl-skills-selection (task 13.5, D41 and the proposal's Impact section). Reads files only.
//
//   node openspec/changes/archive/2026-12-10-add-voice-hitl-skills-selection/notes/docs-sweep.mjs [--tag <git ref>]
//
// Reports:
// 1. every page D41 and Impact name: missing, or not in its folder's meta.ts `pages` (a folder without `pages` orders
//    its files itself: reported as "auto");
// 2. every export added since the tag (default `@webmcp-agents/chat@0.6.0`, the v0.6.0 release) to `@webmcp-agents/core`,
//    `@webmcp-agents/chat` (`.`, `/server`, `/ui`, `/agent`), `@webmcp-agents/voice` (all four entries) and
//    `@webmcp-agents/testing` (`.`, `/chat`, `/server`, `/matchers`) that no reference page imports from that entry.
//    "A reference page" is an `import … from "<entry>"` in a code block of `docs/reference/**`, or in a file under
//    `docs/_examples/shared/reference/**` (which reference pages `<include>`);
// 3. new `*Options` / `*Props` types missing from `OPTION_TYPES` in `apps/docs/scripts/check-docs.mjs`;
// 4. lines in `docs/**` that still say something a recorded deviation made untrue (Kokoro, xAI realtime, page-only
//    confirmation), for a reader to judge.
// Exit code 1 when 1–3 find anything; 4 is advisory.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../../../..");
const tagArg = process.argv.indexOf("--tag");
const TAG = tagArg > 0 ? process.argv[tagArg + 1] : "@webmcp-agents/chat@0.6.0";
const docs = join(root, "docs");
const rel = (p) => relative(root, p);
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
    : [];
let failures = 0;
const out = (line = "") => console.log(line);

// ---------- 1. pages ----------

const PAGES = [
  "more/ask-the-person",
  "more/chat-ui-components",
  "more/text-selection",
  "more/agent-skills",
  "more/voice-input",
  "more/read-aloud",
  "more/voice-mode",
  "security/remote-skills",
  "security/limits",
  "security/redaction",
  "reference/voice/README",
  "reference/voice/meta",
  "reference/testing/voice-mocks",
  "reference/testing/skills",
  "reference/testing/to-have-quote",
  "reference/core/confirm-attributes",
];

/** `pages` of a folder's meta.ts, or null when it lists none (Blume orders the folder itself). */
const metaPages = (folder) => {
  const file = join(docs, folder, "meta.ts");
  if (!existsSync(file)) return undefined;
  const m = /pages\s*:\s*\[([\s\S]*?)\]/.exec(readFileSync(file, "utf8"));
  return m ? [...m[1].matchAll(/["']([^"']+)["']/g)].map((x) => x[1]) : null;
};

out(`1. Pages (D41, Impact)`);
for (const page of PAGES) {
  const base = join(docs, page);
  const file = [".md", ".mdx", ".ts"].map((ext) => base + ext).find(existsSync);
  if (!file) {
    out(`   MISSING  docs/${page}.md(x)`);
    failures++;
    continue;
  }
  const folder = dirname(page);
  const name = page.split("/").pop();
  if (name === "meta" || name === "README") {
    out(`   ok       ${rel(file)}`);
    continue;
  }
  const pages = metaPages(folder);
  if (pages === undefined) {
    out(`   NO META  ${rel(file)}: docs/${folder}/meta.ts is missing`);
    failures++;
  } else if (pages === null) out(`   ok       ${rel(file)} (auto: meta.ts lists no pages)`);
  else if (!pages.includes(name)) {
    out(`   NOT IN META  ${rel(file)}: add "${name}" to docs/${folder}/meta.ts pages`);
    failures++;
  } else out(`   ok       ${rel(file)}`);
}
const refReadme = readFileSync(join(docs, "reference/README.md"), "utf8");
if (!refReadme.includes("./voice/README.md")) {
  out(`   MISSING  docs/reference/README.md has no row for @webmcp-agents/voice`);
  failures++;
} else out(`   ok       docs/reference/README.md links ./voice/README.md`);

// ---------- 2. exports ----------

/** Reads a repo file now (`ref` null) or at a git ref; undefined when it does not exist. */
const read = (path, ref) => {
  if (!ref) return existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : undefined;
  try {
    return execFileSync("git", ["show", `${ref}:${path}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return undefined;
  }
};
const resolveModule = (from, spec, ref) => {
  const base = join(dirname(from), spec.replace(/\.js$/, ""));
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((p) => read(p, ref) !== undefined);
};
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

/** Every name a module exports, following `export *` (value and type alike). */
const exportsOf = (path, ref, seen = new Set()) => {
  const names = new Set();
  if (!path || seen.has(path)) return names;
  seen.add(path);
  const code = read(path, ref);
  if (code === undefined) return names;
  const src = stripComments(code);
  for (const m of src.matchAll(/export\s+(?:type\s+)?\*\s+from\s+["']([^"']+)["']/g)) {
    for (const n of exportsOf(resolveModule(path, m[1], ref), ref, seen)) names.add(n);
  }
  for (const m of src.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const spec of m[1].split(",")) {
      const s = spec.trim().replace(/^type\s+/, "");
      if (!s) continue;
      const parts = s.split(/\s+as\s+/);
      names.add((parts[1] ?? parts[0]).trim());
    }
  }
  for (const m of src.matchAll(
    /export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)/g,
  ))
    names.add(m[1]);
  return names;
};

const ENTRIES = [
  ["@webmcp-agents/core", "packages/core/src/index.ts"],
  ["@webmcp-agents/chat", "packages/chat/src/index.ts"],
  ["@webmcp-agents/chat/server", "packages/chat/src/server/index.ts"],
  ["@webmcp-agents/chat/ui", "packages/chat/src/ui/index.ts"],
  ["@webmcp-agents/chat/agent", "packages/chat/src/agent.ts"],
  ["@webmcp-agents/voice", "packages/voice/src/index.ts"],
  ["@webmcp-agents/voice/local", "packages/voice/src/entries/local.ts"],
  ["@webmcp-agents/voice/realtime", "packages/voice/src/entries/realtime.ts"],
  ["@webmcp-agents/voice/elevenlabs", "packages/voice/src/entries/elevenlabs.ts"],
  ["@webmcp-agents/testing", "packages/testing/src/index.ts"],
  ["@webmcp-agents/testing/chat", "packages/testing/src/chat/index.ts"],
  ["@webmcp-agents/testing/server", "packages/testing/src/server/index.ts"],
];

/** entry → names imported from it by the reference docs. */
const documented = new Map();
const refFiles = [
  ...walk(join(docs, "reference")).filter((f) => f.endsWith(".md") || f.endsWith(".mdx")),
  ...walk(join(docs, "_examples/shared/reference")).filter((f) => /\.(?:[cm]?[jt]sx?)$/.test(f)),
];
for (const file of refFiles) {
  const code = readFileSync(file, "utf8");
  for (const m of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const set = documented.get(m[2]) ?? new Set();
    for (const spec of m[1].split(",")) {
      const s = spec
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0]
        .trim();
      if (s) set.add(s);
    }
    documented.set(m[2], set);
  }
}

/** Names written in backticks anywhere in the reference folder of an entry's package. */
const mentionCache = new Map();
const mentions = (entry) => {
  const pkg = entry.split("/")[1];
  if (mentionCache.has(pkg)) return mentionCache.get(pkg);
  const set = new Set();
  for (const file of walk(join(docs, "reference", pkg)).filter((f) => /\.mdx?$/.test(f)))
    for (const m of readFileSync(file, "utf8").matchAll(/`[^`\n]*`/g)) for (const w of m[0].matchAll(/[A-Za-z_$][\w$]*/g)) set.add(w[0]);
  mentionCache.set(pkg, set);
  return set;
};

// Matchers are documented one file each (docs/reference/testing/<kebab>.md), not imported.
const matcherFile = (name) => join(docs, "reference/testing", `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.md`);
const newMatchers = () => {
  const now = new Set(walk(join(root, "packages/testing/src/matchers")).map((f) => f.split("/").pop().replace(/\.ts$/, "")));
  const then = new Set(
    (read("packages/testing/src/matchers.ts", TAG) ?? "").match(/["']\.\/matchers\/([\w-]+)["']/g)?.map((s) => s.slice(12, -1)) ?? [],
  );
  return [...now].filter((n) => !then.has(n));
};

out();
out(`2. New public exports with no reference page (new since ${TAG})`);
const undocumented = [];
const newOptionTypes = [];
for (const [entry, path] of ENTRIES) {
  const now = exportsOf(path, null);
  const then = exportsOf(path, TAG);
  const added = [...now].filter((n) => !then.has(n)).sort();
  const docsSet = documented.get(entry) ?? new Set();
  const pkgDocs = mentions(entry);
  const notImported = added.filter((n) => !docsSet.has(n));
  const missing = notImported.filter((n) => !pkgDocs.has(n));
  const mentionedOnly = notImported.filter((n) => pkgDocs.has(n));
  newOptionTypes.push(...added.filter((n) => /(?:Options|Props)$/.test(n)).map((n) => [entry, n]));
  out(
    `   ${entry}: ${added.length} new, ${missing.length} named nowhere in its reference, ${mentionedOnly.length} named but in no Import block`,
  );
  for (const n of missing) {
    out(`      - ${n}`);
    undocumented.push(`${entry} ${n}`);
  }
  if (mentionedOnly.length) out(`      (named in a page, no Import line: ${mentionedOnly.join(", ")})`);
}
for (const m of newMatchers()) {
  const camel = m.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  if (!existsSync(matcherFile(camel))) {
    out(`   matcher ${camel}: no docs/reference/testing/${m}.md`);
    undocumented.push(`@webmcp-agents/testing/matchers ${camel}`);
  }
}
const userPage = read("docs/reference/testing/user.md", null) ?? "";
for (const method of ["confirmInChat", "declineInChat", "answer", "select"]) {
  if (!new RegExp(`\`${method}\``).test(userPage)) {
    out(`   user.${method}: no row in docs/reference/testing/user.md`);
    undocumented.push(`user.${method}`);
  }
}
failures += undocumented.length;

// ---------- 3. OPTION_TYPES ----------

out();
out(`3. New option and prop types missing from OPTION_TYPES`);
const checkDocs = readFileSync(join(root, "apps/docs/scripts/check-docs.mjs"), "utf8");
const listed = new Set([...checkDocs.matchAll(/type:\s*"([A-Za-z]+)"/g)].map((m) => m[1]));
const notListed = newOptionTypes.filter(([, n]) => !listed.has(n));
for (const [entry, n] of notListed) out(`   - ${n} (${entry})`);
if (!notListed.length) out(`   none`);
// advisory: an option bag may be documented as a table on its function's page without a check-docs row
out(`   (advisory: ${notListed.length} type(s); a row is needed only where a page has an options table for it)`);

// ---------- 4. stale statements ----------

out();
out(`4. Lines that may state something a deviation made untrue (advisory)`);
const STALE = [
  [/kokoro/i, "Kokoro was dropped: every on-device voice is Supertonic 3"],
  [/xai\/[\w.-]*realtime|xAI[^.\n]{0,60}realtime|realtime[^.\n]{0,60}xAI/i, "xai/ realtime models report not enabled"],
  [
    /Confirm on the page"|only (?:a |the )?(?:trusted )?click on the page|only the page(?:'s)? (?:control|button)/i,
    "the chat's Confirm confirms too",
  ],
  [/one assistant message per (?:turn|response)/i, "one assistant message per model step"],
];
const docFiles = walk(docs).filter((f) => /\.(?:md|mdx)$/.test(f) && !f.includes("/_partials/"));
for (const file of docFiles) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const [re, why] of STALE) if (re.test(line)) out(`   ${rel(file)}:${i + 1}  [${why}]  ${line.trim().slice(0, 140)}`);
  });
}

out();
out(failures ? `docs-sweep: ${failures} finding(s) in 1–3` : "docs-sweep: nothing missing in 1–3");
process.exit(failures ? 1 : 0);
