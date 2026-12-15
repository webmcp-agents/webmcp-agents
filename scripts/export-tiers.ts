/**
 * What each entry of a package exports, read from its source with the TypeScript checker: the value names, split into
 * Main and Reference by their TSDoc (`@remarks Reference`, D22), and the type-only names. The packages' `exports.test.ts`
 * compare it with the spec's tables, so an export added, dropped or re-tiered fails a test.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/** An entry's exports: Main values, Reference values (`@remarks Reference`), type-only names; each sorted. */
export interface EntryExports {
  main: string[];
  reference: string[];
  types: string[];
}

/**
 * Every source entry of the package at `dir` (its `exports` with a `.ts` source), with its exports, keyed by entry
 * (".", "./react", …).
 */
export function entryExports(dir: string): Record<string, EntryExports> {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { exports?: Record<string, string | Record<string, string>> };
  const entries: [string, string][] = [];
  for (const [entry, target] of Object.entries(pkg.exports ?? {})) {
    const source = typeof target === "object" ? target["@webmcp-agents/source"] : undefined;
    if (typeof source === "string" && source.endsWith(".ts")) entries.push([entry, join(dir, source)]);
  }
  const program = ts.createProgram(
    entries.map(([, file]) => file),
    {
      noEmit: true,
      skipLibCheck: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ESNext,
      customConditions: ["@webmcp-agents/source"],
      allowImportingTsExtensions: true,
    },
  );
  const checker = program.getTypeChecker();
  const out: Record<string, EntryExports> = {};
  for (const [entry, file] of entries) {
    const module = checker.getSymbolAtLocation(program.getSourceFile(file) as ts.SourceFile);
    const result: EntryExports = { main: [], reference: [], types: [] };
    for (const symbol of module ? checker.getExportsOfModule(module) : []) {
      const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      if (!(target.flags & ts.SymbolFlags.Value)) {
        result.types.push(symbol.name);
        continue;
      }
      const reference = target
        .getJsDocTags(checker)
        .some((tag) => tag.name === "remarks" && ts.displayPartsToString(tag.text).trimStart().startsWith("Reference"));
      (reference ? result.reference : result.main).push(symbol.name);
    }
    for (const list of Object.values(result)) list.sort();
    out[entry] = result;
  }
  return out;
}
