// Fails when something in source/plan.md is missing from the change's artifacts.
// Run from the change folder: node verification/check-coverage.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const src = read("source/plan.md");
const files = {
  proposal: read("proposal.md"),
  design: read("design.md"),
  spec: read("specs/model-providers/spec.md"),
  tasks: read("tasks.md"),
};
const all = Object.values(files).join("\n");
const lines = src.split("\n");
const missing = [];
const count = (label, items, has) => {
  const lost = items.filter((i) => !has(i));
  for (const l of lost) missing.push(`${label}: ${String(l).slice(0, 110)}`);
  console.log(`${label.padEnd(30)} plan ${String(items.length).padStart(3)}  found ${items.length - lost.length}`);
};
const between = (a, b) => src.slice(src.indexOf(a), b ? src.indexOf(b) : undefined);
const tableRows = (t) => t.split("\n").filter((l) => l.startsWith("|") && !/^\|[-| ]+\|$/.test(l));

// 1. every line of the plan, verbatim, in some artifact (tasks and the task-list headings are checked in 6)
const taskSection = between("## Tasks, file by file", "## Test plan");
// three headings are renamed to OpenSpec's proposal sections; each must be there under its new name
const renamed = {
  "# Plan: HUMAIN Node and Groq as model providers in @webmcp-agents/chat": [
    "proposal",
    "Plan: HUMAIN Node and Groq as model providers in @webmcp-agents/chat",
  ],
  "## Summary": ["proposal", "## Why"],
  "## Scope": ["proposal", "## What Changes"],
};
const plain = lines.filter((l) => l.trim() && !taskSection.includes(l));
count("plan lines (verbatim)", plain, (l) => (renamed[l] ? files[renamed[l][0]].includes(renamed[l][1]) : all.includes(l)));

// 2. decisions D1..D15: heading verbatim in design.md, in order
const ds = lines.filter((l) => /^### D\d+\. /.test(l));
count("decisions", ds, (d) => files.design.includes(d));
const order = ds.map((d) => files.design.indexOf(d));
if (order.some((v, i) => i && v < order[i - 1])) missing.push("decisions out of order");

// 3. requirements, scenarios, WHEN/THEN, in spec.md
const reqs = lines.filter((l) => l.startsWith("### Requirement: "));
count("requirements", reqs, (r) => files.spec.includes(r));
const scen = between("## Requirements and scenarios", "## Edge cases");
count(
  "scenarios",
  scen.split("\n").filter((l) => l.startsWith("#### Scenario: ")),
  (s) => files.spec.includes(s),
);
count(
  "WHEN/THEN lines",
  scen.split("\n").filter((l) => /^- \*\*(WHEN|THEN)\*\*/.test(l)),
  (s) => files.spec.includes(s),
);
count(
  "SHALL statements",
  scen.split("\n").filter((l) => / SHALL /.test(l)),
  (s) => files.spec.includes(s),
);

// 4. code blocks, byte for byte
const blocks = [...src.matchAll(/^ *```[^\n]*\n[\s\S]*?^ *```/gm)].map((m) => m[0]);
count("code blocks (design.md)", blocks, (b) => files.design.includes(b));

// 5. table rows, per table
const edge = between("## Edge cases", "## Tasks, file by file");
for (const g of edge.split("\n### ").slice(1)) {
  const name = g.split("\n")[0];
  count(`edge rows: ${name}`, tableRows(g), (r) => files.design.includes(r));
}
count("out-of-scope rows", tableRows(between("Out of scope", "## Provider facts")), (r) => files.proposal.includes(r));
count("provider facts rows", tableRows(between("## Provider facts", "## Where providers")), (r) => files.design.includes(r));
count("wired-today rows", tableRows(between("## Where providers", "## Design decisions")), (r) => files.design.includes(r));
count("decision table rows", tableRows(between("## Design decisions", "## Requirements")), (r) => files.design.includes(r));
count("open-question rows", tableRows(between("### To confirm", "### Risks")), (r) => files.design.includes(r));

// 6. tasks: each plan checkbox → "- [ ] or - [x] <g>.<n> <text>" in tasks.md, in order
const ptasks = [...taskSection.matchAll(/^- \[ \] (.+)$/gm)].map((m) => m[1]);
const ttasks = [...files.tasks.matchAll(/^- \[[ x]\] (\d+)\.(\d+) (.+)$/gm)];
count("plan tasks (groups 1-11)", ptasks, (t) => ttasks.some((m) => +m[1] <= 11 && m[3] === t));
const groups = [...taskSection.matchAll(/^### (\d+)\. (.+)$/gm)].map((m) => `## ${m[1]}. ${m[2]}`);
count("task groups", groups, (g) => files.tasks.includes(g));

// 7. test-plan rows → one task each, cell text intact
const tp = between("## Test plan", "## Verification");
const [t1, t2] = tp
  .split("Model id guidance adds these")
  .map(tableRows)
  .map((r) => r.slice(1));
const asTask = (r) => {
  const [f, c] = r.slice(2, -2).split(" | ");
  return `${f}: ${c}`;
};
count("test rows (providers)", t1, (r) => ttasks.some((m) => m[1] === "12" && m[3] === asTask(r)));
count("test rows (guidance)", t2, (r) => ttasks.some((m) => m[1] === "13" && m[3] === asTask(r)));

// 8. verification steps
const ver = between("## Verification", "## Open questions");
const [, , real, guide] = ver.split(/^### /m);
const steps = (t, g) => [...t.matchAll(/^(\d+)\. (.+)$/gm)].map((m) => [g, m[1], m[2]]);
count("manual steps (real keys)", steps(real, "15"), ([g, n, s]) =>
  ["- [ ]", "- [x]"].some((b) => files.tasks.includes(`${b} ${g}.${n} ${s}`)),
);
count("manual steps (guidance)", steps(guide, "16"), ([g, n, s]) =>
  ["- [ ]", "- [x]"].some((b) => files.tasks.includes(`${b} ${g}.${n} ${s}`)),
);
const cmds = ver
  .split("```bash")[1]
  .split("```")[0]
  .split("\n")
  .filter((l) => /^(!|pnpm)/.test(l));
count("automated commands (tasks)", cmds, (c) => files.tasks.includes(c.split(/\s{2,}#/)[0].trim()));

// 9. risks and follow-ups
count(
  "risks",
  [...between("### Risks", "### Follow-up").matchAll(/^- (.+)$/gm)].map((m) => m[0]),
  (r) => files.design.includes(r),
);
const fu = between("### Follow-up", undefined);
count(
  "follow-ups",
  [...fu.matchAll(/^\d+\. .+$/gm), ...fu.matchAll(/^A sixth.+$/gm)].map((m) => m[0]),
  (r) => files.design.includes(r),
);

if (missing.length) {
  console.error(`\nMISSING (${missing.length}):\n${missing.join("\n")}`);
  process.exit(1);
}
console.log("\nNothing from the source plan is missing.");
