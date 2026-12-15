#!/usr/bin/env node
// Checks a built app for code it never asked for (task 13.4 of add-voice-hitl-skills-selection; R-UI-1 and the voice
// package's "a page that imports none of the new entries downloads no model code, no worker and no catalog component").
//
//   node scripts/check-voice-bundle.mjs [dist] [src]        defaults: examples/ecommerce/dist examples/ecommerce/src
//
// Build the app first (`pnpm --filter @webmcp-agents/example-ecommerce build`). Plain Node, no dependency. It fails when:
// - a chunk the page itself loads (its entry scripts and everything they import, outside a local-agent worker) holds
//   transformers.js or onnxruntime-web. `@webmcp-agents/client/local` loads transformers.js inside its own worker
//   (named "web-agents-local-model"), which is the one place they may be, and only when the app uses that adapter;
// - any chunk holds a worker or the model code of `@webmcp-agents/client/voice` (its worker names, file names, model repos);
// - any chunk holds a catalog component (`ask_*` / `show_*` of `@webmcp-agents/client/ui`) the app's source did not import.
// It also refuses to judge an app whose source imports `@webmcp-agents/client/voice`: the check is for a page without voice.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, process.argv[2] ?? "examples/ecommerce/dist");
const src = resolve(root, process.argv[3] ?? "examples/ecommerce/src");
const rel = (p) => relative(root, p);

if (!existsSync(join(dist, "index.html"))) {
  console.error(`check-voice-bundle: ${rel(dist)}/index.html is missing. Build the app first.`);
  process.exit(2);
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

// ---------- 1. the app's own imports ----------

const sources = walk(src).filter((f) => /\.(?:[cm]?[jt]sx?)$/.test(f));
const problems = [];
const CATALOG_IDS = {
  askConfirmation: "ask_confirmation",
  askChoice: "ask_choice",
  askForm: "ask_form",
  showList: "show_list",
  showCard: "show_card",
  showTable: "show_table",
  showDetails: "show_details",
  showNotice: "show_notice",
};
const imported = new Set();
for (const file of sources) {
  const code = readFileSync(file, "utf8");
  if (/from\s*["']@webmcp-agents\/voice(?:\/[^"']*)?["']|import\(\s*["']@webmcp-agents\/voice/.test(code)) {
    console.error(`check-voice-bundle: ${rel(file)} imports @webmcp-agents/client/voice; this check is for an app without voice.`);
    process.exit(2);
  }
  for (const m of code.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']@webmcp-agents\/chat\/ui["']/g)) {
    if (/^\s*type\b/.test(m[0].slice(6))) continue; // `import type { … }` brings no component
    for (const spec of m[1].split(",")) {
      const name = spec
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0];
      if (spec.trim().startsWith("type ")) continue;
      if (name === "catalog") for (const id of Object.values(CATALOG_IDS)) imported.add(id);
      else if (CATALOG_IDS[name]) imported.add(CATALOG_IDS[name]);
    }
  }
  if (/import\s*\*\s*as\s+\w+\s+from\s*["']@webmcp-agents\/chat\/ui["']/.test(code))
    for (const id of Object.values(CATALOG_IDS)) imported.add(id);
}

// ---------- 2. the chunks and how they reach each other ----------

const files = walk(dist).filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));
const code = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
const byName = new Map(files.map((f) => [basename(f), f]));

/** Every chunk a chunk names (static and dynamic imports, `new URL(…)`, workers): bundlers keep file names whole. */
const refs = (file) => {
  const text = code.get(file);
  return files.filter((other) => other !== file && text.includes(basename(other)));
};

/** Chunks started as a local-agent worker: `new Worker(new URL("<chunk>", …), { …, name: "web-agents-local-model" })`. */
const LOCAL_AGENT_WORKER = "web-agents-local-model";
const localAgentWorkers = new Set();
const WORKER = /new\s+Worker\(\s*new\s+URL\(\s*["'`]([^"'`]+)["'`][^)]*\)\s*,\s*\{([^}]*)\}/g;
for (const [, text] of code) {
  for (const m of text.matchAll(WORKER)) {
    const name = /name\s*:\s*["'`]([^"'`]+)["'`]/.exec(m[2])?.[1];
    const file = byName.get(basename(m[1]));
    if (file && name === LOCAL_AGENT_WORKER) localAgentWorkers.add(file);
  }
}

const html = readFileSync(join(dist, "index.html"), "utf8");
const entries = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)=["']([^"']+\.m?js)["']/g)]
  .map((m) => byName.get(basename(m[1])))
  .filter(Boolean);
if (!entries.length) problems.push(`${rel(dist)}/index.html names no script chunk`);

/** The chunks the page loads on its main thread (and through any worker that is not local-agent's). */
const page = new Set();
const queue = [...entries];
while (queue.length) {
  const file = queue.shift();
  if (page.has(file) || localAgentWorkers.has(file)) continue;
  page.add(file);
  queue.push(...refs(file));
}

// ---------- 3. what may not be there ----------

const MODEL_RUNTIME = [
  ["transformers.js", /huggingface\.co|@huggingface\/transformers|AutoModelForCausalLM|transformers\.web/],
  ["onnxruntime-web", /onnxruntime-web|ort-wasm|InferenceSession\.create|onnxruntime/],
];
const VOICE = [
  ["a voice worker", /web-agents-(?:transcriber|speaker)|(?:transcriber|speaker)\.worker/],
  ["voice model code", /Supertone\/supertonic|onnx-community\/(?:whisper-|moonshine-|silero-vad|Voxtral)/],
];
const CATALOG = new RegExp(`["'\`](${Object.values(CATALOG_IDS).join("|")})["'\`]`, "g");

for (const file of files) {
  const text = code.get(file);
  const name = rel(file);
  if (page.has(file)) {
    for (const [what, re] of MODEL_RUNTIME) {
      const hit = text.match(re);
      if (hit) problems.push(`${name} (loaded by the page, not by a local-agent worker) holds ${what} (${hit[0]})`);
    }
  }
  if (/(?:transcriber|speaker)\.worker/.test(basename(file))) problems.push(`${name} is a worker of @webmcp-agents/client/voice`);
  for (const [what, re] of VOICE) {
    const hit = text.match(re);
    if (hit) problems.push(`${name} holds ${what} of @webmcp-agents/client/voice (${hit[0]})`);
  }
  const stray = new Set([...text.matchAll(CATALOG)].map((m) => m[1]).filter((id) => !imported.has(id)));
  if (stray.size) problems.push(`${name} holds catalog components the app did not import: ${[...stray].join(", ")}`);
}

// ---------- 4. report ----------

const summary = [
  `${files.length} chunks, ${page.size} loaded by the page`,
  `${localAgentWorkers.size} local-agent worker(s)`,
  `catalog imported: ${imported.size ? [...imported].join(", ") : "none"}`,
].join("; ");
if (problems.length) {
  console.error(`check-voice-bundle: ${problems.length} problem(s) in ${rel(dist)} (${summary})\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `check-voice-bundle: ${rel(dist)} is clean (${summary}): no transformers.js or onnxruntime-web on the page, no voice worker or model code, no catalog component the app did not import`,
);
