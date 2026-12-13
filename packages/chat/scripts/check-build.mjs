// Checks the built `dist` (run by `check-exports`, which Turbo runs after `build`). Not a Vitest test: `test` runs
// beside `build`, and tsdown empties `dist` while it builds.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, "../dist");
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const problems = [];

// Provider packages are optional peers: a .d.ts that imports one breaks the types of an app without it.
for (const file of files(dist).filter((f) => f.endsWith(".d.ts"))) {
  const hit = readFileSync(file, "utf8").match(/["'](@ai-sdk\/(?!provider)[^"']+|@openrouter\/[^"']+)["']/);
  if (hit) problems.push(`${file} imports ${hit[1]} (an optional peer)`);
}

// Provider code stays on the server: never in the client or /agent entries.
for (const entry of ["index.js", "agent.js"]) {
  const hit = readFileSync(join(dist, entry), "utf8").match(/@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com/);
  if (hit) problems.push(`dist/${entry} holds provider code (${hit[0]})`);
}

// The UI catalog is opt-in (R-UI-1): the main entry and every chunk it loads hold no catalog component and no
// checker; they live in `ui.js` (and chunks only it loads), so a page that never imports `/ui` ships none of it.
// string literals, not names: comments in the main entry may mention the components
const CATALOG =
  /["'`](?:ask_confirmation|ask_choice|ask_form|show_list|show_card|show_table|show_details|show_notice)["'`]|the catalog does not support/;
const loaded = new Set();
const visit = (file) => {
  if (loaded.has(file)) return;
  loaded.add(file);
  const code = readFileSync(file, "utf8");
  for (const m of code.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) visit(join(file, "..", m[1]));
};
visit(join(dist, "index.js"));
// The primitives only the catalog uses (design D3: field, checkbox, table, alert) stay out of the main entry too,
// found by their `data-slot` strings: a page that never imports `/ui` ships none of them.
const UI_ONLY_PRIMITIVES = /["'`](?:field-set|field-error|checkbox-indicator|table-container|alert-description)["'`]/;
for (const file of loaded) {
  const code = readFileSync(file, "utf8");
  const hit = code.match(CATALOG);
  if (hit) problems.push(`${file} (loaded by dist/index.js) holds catalog code (${hit[0]})`);
  const primitive = code.match(UI_ONLY_PRIMITIVES);
  if (primitive) problems.push(`${file} (loaded by dist/index.js) holds a /ui-only primitive (data-slot ${primitive[0]})`);
}
if (!readFileSync(join(dist, "ui.js"), "utf8").match(/["'`]ask_choice["'`]/)) problems.push("dist/ui.js does not hold the catalog");

if (problems.length) {
  console.error(`check-build: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("check-build: no provider code in the client entries or the types, no catalog code or /ui-only primitive in the main entry");
