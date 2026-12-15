// Checks the built `dist` (run by `check-exports`, which Turbo runs after `build`). Not a Vitest test: `test` runs
// beside `build`, and tsdown empties `dist` while it builds.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, "../dist");
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const problems = [];

// The telemetry peers are optional (src/observability/peers.ts): every `import()` of one keeps the comments that make
// webpack, Turbopack and Vite leave it alone, or `next build` fails in an app that has not installed them.
const PEER = /import\(([^)]*?)["']((?:@opentelemetry\/[^"']+)|@ai-sdk\/otel)["']\s*\)/g;
const IGNORED = ["webpackIgnore: true", "turbopackIgnore: true", "@vite-ignore"];
let found = 0;
for (const file of files(dist).filter((f) => f.endsWith(".js"))) {
  for (const [, comments, peer] of readFileSync(file, "utf8").matchAll(PEER)) {
    found++;
    const missing = IGNORED.filter((c) => !comments.includes(c));
    if (missing.length) problems.push(`${file}: import("${peer}") lost ${missing.join(", ")}`);
  }
}
if (found < 5) problems.push(`found ${found} telemetry peer import()s in dist, expected 5`);

if (problems.length) {
  console.error(`check-build: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
