/**
 * Bundle-size budget for @webmcp-agents/client's chat entries, min+gz, measured on the built `dist` as a consumer's bundler sees an
 * import of it: the entry and every chunk it imports statically, minified and gzipped, with its npm dependencies and
 * peers (React, `ai`, `zod`, `yaml`, core) left out. The primitives' libraries (React Aria, cva, tailwind-merge) are
 * inlined into `dist` (design D2), so they count. A chunk reached only by a dynamic import is reported apart.
 *
 *   pnpm --filter @webmcp-agents/client/chat size                 # after `build`
 *   node scripts/size.mjs --dist <other dist> --report     # measure another build (no budget), e.g. v0.7.1's
 *
 * Budgets (design "Risks": size): the rebuild on React Aria (group 8, 2026-12-13), measured against v0.7.1 built from
 * its tag the same way. See openspec/changes/archive/2026-12-13-rebuild-chat-ui-on-shadcn-aria/notes/size.md for the numbers and what
 * makes up the difference.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const KB = 1024;
const args = process.argv.slice(2);
const at = args.indexOf("--dist");
const dist = at >= 0 ? resolve(args[at + 1]) : resolve(import.meta.dirname, "../dist");
const reportOnly = args.includes("--report");

/**
 * `ui.js` is never imported alone (a page that passes `ui` renders `<AgentChat>`), so it is measured as what it adds
 * on top of the chat entry: both entries together, minus the chat entry. The two share the primitives' chunk.
 */
const CHECKS = [
  // +1 KB in v0.9 phase 1: server tools in the browser (confirm via the chat, sealed results, the page/server label)
  // +3.25 KB in phase 2: the manifest client, `model` / `llm`, voice from the manifest, and the development warnings
  // and old signatures of every API they replace (those go in phase 3, where each entry gets its own budget)
  // phase 3: the chat entry carries the two locales (R-PKG-14), which had entries of their own. Measured with
  // `export *`, so they count here (+0.9 KB over v0.8's 152 KB, with the agent-runner chunk); a page that imports neither drops them (sideEffects).
  { name: "@webmcp-agents/client/chat (dist/chat.js)", files: ["chat.js"], budget: 153.5 * KB },
  { name: "@webmcp-agents/client/ui (dist/ui.js), on top of chat.js", files: ["chat.js", "ui.js"], minus: ["chat.js"], budget: 41.5 * KB },
];

/** A bare import (a package): left to the app's own bundle. */
const bare = (id) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("\0");

async function size(files) {
  // A real file (not a virtual module): Vite's lib mode resolves the entry from disk.
  const dir = await mkdtemp(join(tmpdir(), "web-agents-chat-size-"));
  const entry = join(dir, "entry.js");
  // `export *` of two entries would clash on shared names: import them for their side of the graph instead
  await writeFile(entry, files.map((f, i) => `export * as e${i} from ${JSON.stringify(join(dist, f))};`).join("\n"));
  try {
    const out = await build({
      configFile: false,
      logLevel: "silent",
      build: {
        write: false,
        minify: true,
        lib: { entry, formats: ["es"], fileName: "out" },
        rollupOptions: { external: bare },
      },
    });
    const chunks = (Array.isArray(out) ? out[0] : out).output.filter((o) => o.type === "chunk");
    const gz = (chunk) => gzipSync(chunk.code, { level: 9 }).length;
    const main = chunks.find((c) => c.isEntry);
    const upFront = new Set([main.fileName, ...main.imports]);
    return {
      bytes: chunks.filter((c) => upFront.has(c.fileName)).reduce((sum, c) => sum + gz(c), 0),
      lazy: chunks.filter((c) => !upFront.has(c.fileName)).map((c) => ({ name: c.name, bytes: gz(c) })),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

let failed = false;
for (const check of CHECKS) {
  const measured = await size(check.files);
  const lazy = measured.lazy;
  const bytes = measured.bytes - (check.minus ? (await size(check.minus)).bytes : 0);
  const ok = reportOnly || bytes <= check.budget;
  failed ||= !ok;
  const budget = reportOnly ? "" : ` (budget ${check.budget / KB} KB)`;
  console.log(`${ok ? "ok  " : "FAIL"} ${check.name}: ${(bytes / KB).toFixed(2)} KB min+gz, ${bytes} B${budget}`);
  for (const chunk of lazy) console.log(`       + ${chunk.name} on demand: ${(chunk.bytes / KB).toFixed(2)} KB, not counted`);
}
if (failed) process.exit(1);
