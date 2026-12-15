#!/usr/bin/env node
/**
 * No vendor, platform or "cloud" word in the public API (R-PKG-3, R-PKG-4): run in a package directory after its
 * build (each package's `check-exports`), it reads the built `.d.ts` files its `exports` name and fails when the
 * package name, an entry path, an export name or a property key of a type declared there (an option, a field of a
 * result) contains a banned word, in any case. Vendors belong in what the developer writes: their own imports and
 * model id strings.
 *
 *   node ../../scripts/check-names.mjs            # in packages/<name>
 *   node scripts/check-names.mjs packages/client  # from the repository root
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

/** The words no public name may contain (R-PKG-3's list). */
const BANNED = ["vercel", "upstash", "turnstile", "elevenlabs", "cloud"];
const BANNED_RE = new RegExp(BANNED.join("|"), "i");

const dir = resolve(process.argv[2] ?? ".");
const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ts = createRequire(join(dir, "package.json"))("typescript");

// ---------- 1. the package's own names: its name and its entry paths ----------
/** @type {{ where: string, name: string }[]} */
const found = [];
const check = (where, name) => {
  if (BANNED_RE.test(name)) found.push({ where, name });
};
check("package name", pkg.name);
const entries = [];
for (const [path, target] of Object.entries(pkg.exports ?? {})) {
  check("entry path", path);
  const types = typeof target === "object" && target ? (target.types ?? target.import?.types) : undefined;
  if (typeof types === "string" && types.endsWith(".d.ts")) entries.push({ path, file: join(dir, types) });
}
const missing = entries.filter((e) => !existsSync(e.file));
if (missing.length) {
  console.error(`check-names: ${pkg.name} is not built (missing ${missing.map((e) => e.file).join(", ")}). Run its build first.`);
  process.exit(1);
}

// ---------- 2. every export name, and every key of every type the built declarations hold ----------
const program = ts.createProgram(
  entries.map((e) => e.file),
  { noEmit: true, skipLibCheck: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler },
);
const checker = program.getTypeChecker();
for (const { path, file } of entries) {
  const module = checker.getSymbolAtLocation(program.getSourceFile(file));
  for (const sym of module ? checker.getExportsOfModule(module) : []) check(`export of ${pkg.name}${path.slice(1)}`, sym.name);
}
const dist = join(dir, "dist");
const keyKinds = new Set([
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.EnumMember,
]);
for (const sf of program.getSourceFiles()) {
  if (!sf.fileName.startsWith(dist)) continue;
  const visit = (node) => {
    if (keyKinds.has(node.kind) && node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
      check(`key in ${sf.fileName.slice(dir.length + 1)}`, node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// ---------- report ----------
if (found.length) {
  const unique = [...new Map(found.map((f) => [`${f.where} ${f.name}`, f])).values()];
  console.error(`check-names: ${pkg.name} has ${unique.length} public name(s) with a banned word (${BANNED.join(", ")}):`);
  for (const f of unique) console.error(`  ${f.name}  (${f.where})`);
  process.exit(1);
}
console.log(`check-names: ${pkg.name}: ${entries.length} entries, no banned word.`);
