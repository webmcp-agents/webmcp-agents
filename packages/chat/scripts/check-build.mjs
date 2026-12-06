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

if (problems.length) {
  console.error(`check-build: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("check-build: no provider code in the client entries or the types");
