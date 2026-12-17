#!/usr/bin/env node
// Writes the chat's one stylesheet (design D4, D5): src/chat/styles/tokens.css, then the shell's hand-written layout
// (src/chat/styles/layout.css: launcher, panel, dock, resize handle, phone sheet), then the utilities of
// src/chat/styles/chat.tailwind.css compiled with Tailwind and scoped to the chat. Apps import `@webmcp-agents/client/chat.css` and need no Tailwind.
//
//   node scripts/build-css.mjs          # dist/chat.css and src/chat/styles/chat.css (what the source condition serves)
//   node scripts/build-css.mjs --watch  # src/chat/styles/chat.css, again on every change under src (the `dev` script)
//
// It fails (exit 1, nothing written) when the output holds an `@layer` (an app's unlayered element rule would then
// beat the chat) or a rule outside the chat: every selector must name `.wa-chat` (the root, its parts, the scope this
// script adds to each utility), except the documented page-level rules below.
import { mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { compile, optimize, Polyfills } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

const root = join(import.meta.dirname, "..");
const src = join(root, "src");
const styles = join(src, "chat/styles");
const ENTRY = join(styles, "chat.tailwind.css");
const TOKENS = join(styles, "tokens.css");
const LAYOUT = join(styles, "layout.css");
const OUT_SOURCE = join(styles, "chat.css");
const OUT_DIST = join(root, "dist/chat.css");

/** The scope every utility gets: the chat's root or anything inside it, at zero specificity. */
const SCOPE = ":where(.wa-chat, .wa-chat *)";

/**
 * Tailwind's own stylesheets, which the entry imports (`tailwindcss/theme.css`, `tailwindcss/utilities.css`) and the
 * compiler loads from node_modules: resolved up front so a missing install fails here, by name, not as an import error
 * deep in the compiler.
 */
const require = createRequire(import.meta.url);
try {
  require.resolve("tailwindcss/theme.css");
  require.resolve("tailwindcss/utilities.css");
} catch {
  throw new Error("build-css: Tailwind's stylesheets were not found; install the chat package's devDependencies (pnpm install)");
}

/**
 * Selectors allowed outside `.wa-chat`, each documented in tokens.css: the room the docked panel makes on the page,
 * the cursor while it is resized, and the highlight of quoted page text (a page-level pseudo-element).
 */
const PAGE_LEVEL = [
  /^html(?::not\(\[dir="rtl"\]\)|\[dir="rtl"\])?\[data-wa-chat-dock="(?:left|right)"\] body$/,
  /^html(?::not\(\[dir="rtl"\]\)|\[dir="rtl"\])\[data-wa-chat-dock="left"\] body\[data-scroll-locked\]$/,
  /^html\[data-wa-chat-resizing\]$/,
  /^::highlight\(wa-quote\)$/,
];

// ---------- 1. a tiny CSS walker: style rules with their parent at-rules ----------

/**
 * Calls `onRule(prelude, parents)` for every rule (style or at-rule with a block) and returns the CSS with each style
 * rule's prelude replaced by what `onRule` returns. Comments and strings are respected; nothing else is parsed.
 */
function walk(css, onRule) {
  let out = "";
  let prelude = "";
  const stack = [];
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      const stop = end < 0 ? css.length : end + 2;
      prelude += css.slice(i, stop);
      i = stop - 1;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      prelude += css.slice(i, j + 1);
      i = j;
      continue;
    }
    if (c === "{") {
      const head = prelude.replace(/\/\*[\s\S]*?\*\//g, "").trim();
      const kept = onRule(head, stack) ?? head;
      out += `${prelude.slice(0, prelude.length - prelude.trimStart().length) + kept} {`;
      stack.push(head);
      prelude = "";
      continue;
    }
    if (c === "}") {
      out += `${prelude}}`;
      prelude = "";
      stack.pop();
      continue;
    }
    if (c === ";" && stack.length === 0) {
      out += `${prelude};`;
      prelude = "";
      continue;
    }
    prelude += c;
  }
  return out + prelude;
}

/** A selector list split at its top-level commas. */
function splitList(selector) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "\\") i++;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      parts.push(selector.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(selector.slice(start).trim());
  return parts;
}

const isStyleRule = (prelude, parents) => !prelude.startsWith("@") && !parents.some((p) => /^@(?:-\w+-)?keyframes\b/.test(p));
/** The first class of a `wa:` utility in a selector: `.wa\:hover\:bg-primary`, escapes included. */
const UTILITY = /\.wa\\:(?:\\.|[\w-])+/;

// ---------- 2. compile the utilities ----------

/** The compiled, scoped utilities of chat.tailwind.css. */
async function utilities() {
  const entry = readFileSync(ENTRY, "utf8");
  const compiler = await compile(entry, { base: styles, from: ENTRY, onDependency: () => {}, polyfills: Polyfills.None });
  const sources = compiler.sources.map(({ base, pattern, negated }) => ({ base, pattern, negated }));
  const scanner = new Scanner({ sources });
  const raw = compiler.build(scanner.scan());
  const flat = optimize(raw, { file: "chat.css", minify: false }).code;
  return walk(flat, (prelude, parents) => {
    if (!isStyleRule(prelude, parents)) return prelude;
    // theme values Tailwind puts on the document root belong to the chat's root
    if (/^:root\s*,\s*:host$/.test(prelude) || prelude === ":root" || prelude === ":host") return ":where(.wa-chat)";
    return splitList(prelude)
      .map((sel) => (UTILITY.test(sel) ? sel.replace(UTILITY, (cls) => `${cls}${SCOPE}`) : sel))
      .join(", ");
  });
}

// ---------- 3. check and write ----------

/** What is wrong with a stylesheet: an `@layer`, or a style rule outside the chat. */
function problems(css) {
  const found = [];
  if (/@layer\b/.test(css)) found.push("an @layer rule (an app's unlayered element rules would beat the chat)");
  for (const [, name] of css.matchAll(/@keyframes\s+([\w-]+)/g)) {
    if (!name.startsWith("wa-chat-"))
      found.push(`@keyframes ${name} (a page's own keyframes of that name would clash; map the animation to a wa-chat- one)`);
  }
  walk(css, (prelude, parents) => {
    if (!isStyleRule(prelude, parents)) return prelude;
    for (const sel of splitList(prelude)) {
      if (/\.wa-chat(?:__|(?![\w\\-]))/.test(sel) || PAGE_LEVEL.some((re) => re.test(sel))) continue;
      found.push(`a rule outside the chat: ${sel}`);
    }
    return prelude;
  });
  return found;
}

/** Builds the stylesheet; writes it where asked, or throws listing what is wrong. */
export async function buildCss({ dist = true } = {}) {
  const header = "/* @webmcp-agents/client/chat.css: generated by scripts/build-css.mjs from src/chat/styles/*.css. Do not edit. */\n";
  const css = `${header}${readFileSync(TOKENS, "utf8")}\n${readFileSync(LAYOUT, "utf8")}\n/* ---------- utilities (src/chat/styles/chat.tailwind.css) ---------- */\n${await utilities()}`;
  const wrong = problems(css);
  if (wrong.length) throw new Error(`build-css: ${wrong.length} problem(s)\n  ${wrong.join("\n  ")}`);
  const targets = dist ? [OUT_SOURCE, OUT_DIST] : [OUT_SOURCE];
  for (const file of targets) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, css);
  }
  return { css, files: targets.map((f) => relative(root, f)) };
}

// ---------- 4. the command ----------

const isMain = process.argv[1] && import.meta.filename === process.argv[1];
if (isMain) {
  const watching = process.argv.includes("--watch");
  const run = async () => {
    try {
      const { css, files } = await buildCss({ dist: !watching });
      console.log(`build-css: ${files.join(", ")} (${(css.length / 1024).toFixed(1)} KB)`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      if (!watching) process.exit(1);
    }
  };
  await run();
  if (watching) {
    let timer;
    watch(src, { recursive: true }, (_event, file) => {
      // its own output, and files the build never reads
      if (!file || file.endsWith("styles/chat.css") || !/\.(tsx?|css)$/.test(file)) return;
      clearTimeout(timer);
      timer = setTimeout(run, 100);
    });
  }
}
