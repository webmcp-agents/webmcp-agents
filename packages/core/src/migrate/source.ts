/**
 * Rewrites one source file's imports from the 0.8 packages to `core`, `client` and `server` (R-PKG-9): module
 * specifiers, renamed exports (with their uses in the file, or an alias where renaming could clash), and import
 * declarations merged or split by new entry. What has no new home is left as it is and reported.
 */
import type * as TS from "typescript";
import { type MigrationIndex, type MigrationRow, packageOf } from "./map";

/** The TypeScript module the codemod parses with (the project's own). */
export type TypeScript = typeof TS;

/** Something the codemod left for a person: a removed API, or an import it cannot rewrite safely. */
export interface MigrationNote {
  /** 1-based line in the file. */
  line: number;
  /** The old entry. */
  from: string;
  /** The API, or what the import is (`* as x`, a string). */
  name: string;
  /** What to do. */
  use: string;
  /** The migration page's section. */
  docs: string;
}

/** A migrated file. */
export interface SourceResult {
  code: string;
  changed: boolean;
  notes: MigrationNote[];
  /** The `@webmcp-agents/*` packages the file imports afterwards. */
  packages: Set<string>;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

/** One specifier that goes to a new declaration. */
interface Spec {
  /** The exported name it reads. */
  imported: string;
  /** The local (import) or public (export) name. */
  local: string;
  /** `type` on the specifier itself. */
  typeOnly: boolean;
}

/** The new declarations of one kind (import / export, type-only or not) for one entry. */
interface Group {
  kind: "import" | "export";
  module: string;
  typeOnly: boolean;
  specs: Spec[];
  /** The declaration whose place it takes: the first one it draws from, or an existing one of the same entry. */
  home: TS.ImportDeclaration | TS.ExportDeclaration;
  /** Whether `home` already imports from `module` (then it is merged into, not replaced). */
  mergeInto: boolean;
}

const EXTENSION_KIND: Record<string, keyof typeof TS.ScriptKind> = {
  ts: "TS",
  mts: "TS",
  cts: "TS",
  tsx: "TSX",
  js: "JSX",
  mjs: "JSX",
  cjs: "JSX",
  jsx: "JSX",
};

/** Migrates the code of a JS / TS file (`fileName` only picks the syntax). */
export function migrateSource(ts: TypeScript, index: MigrationIndex, code: string, fileName: string): SourceResult {
  const ext = fileName.split(".").pop() ?? "ts";
  const kind = ts.ScriptKind[EXTENSION_KIND[ext] ?? "TSX"];
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind);
  const edits: Edit[] = [];
  const notes: MigrationNote[] = [];
  const handled = new Set<number>(); // string literals already rewritten (their start)
  const lineOf = (node: TS.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const note = (node: TS.Node, from: string, name: string, use: string, docs = index.map.docs) =>
    notes.push({ line: lineOf(node), from, name, use, docs });
  const noteRow = (node: TS.Node, row: MigrationRow) => note(node, row.from, row.name, row.use ?? "", index.link(row));
  const rewriteString = (lit: TS.StringLiteralLike, to: string) => {
    handled.add(lit.getStart(sf));
    const quote = lit.getText(sf)[0] ?? '"';
    edits.push({ start: lit.getStart(sf), end: lit.getEnd(), text: `${quote}${to}${quote}` });
  };

  const identifiers = new Set<string>();
  const collect = (node: TS.Node): void => {
    if (ts.isIdentifier(node)) identifiers.add(node.text);
    ts.forEachChild(node, collect);
  };
  collect(sf);

  // ---------- 1. top-level import / export declarations ----------
  const groups: Group[] = [];
  const touched = new Map<TS.Node, Spec[]>(); // a rewritten declaration → what stays with the old entry
  const renames = new Map<string, string>(); // old local name → new, for uses in the file
  const existing = (kindOf: "import" | "export", module: string, typeOnly: boolean) =>
    sf.statements.find(
      (s): s is TS.ImportDeclaration | TS.ExportDeclaration =>
        ((kindOf === "import" &&
          ts.isImportDeclaration(s) &&
          !!s.importClause?.namedBindings &&
          ts.isNamedImports(s.importClause.namedBindings) &&
          !s.importClause.name) ||
          (kindOf === "export" && ts.isExportDeclaration(s) && !!s.exportClause && ts.isNamedExports(s.exportClause))) &&
        !!s.moduleSpecifier &&
        ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text === module &&
        declTypeOnly(ts, s) === typeOnly,
    );
  const groupFor = (kindOf: "import" | "export", module: string, typeOnly: boolean, from: TS.ImportDeclaration | TS.ExportDeclaration) => {
    let group = groups.find((g) => g.kind === kindOf && g.module === module && g.typeOnly === typeOnly);
    if (!group) {
      const target = existing(kindOf, module, typeOnly);
      group = { kind: kindOf, module, typeOnly, specs: [], home: target ?? from, mergeInto: !!target };
      groups.push(group);
    }
    return group;
  };

  for (const statement of sf.statements) {
    const isImport = ts.isImportDeclaration(statement);
    if (!isImport && !ts.isExportDeclaration(statement)) continue;
    const literal = statement.moduleSpecifier;
    if (!literal || !ts.isStringLiteral(literal) || !index.isOld(literal.text)) continue;
    const from = literal.text;
    const whole = index.moduleOf(from);
    const named = isImport
      ? statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings) && !statement.importClause.name
        ? statement.importClause.namedBindings.elements
        : undefined
      : statement.exportClause && ts.isNamedExports(statement.exportClause)
        ? statement.exportClause.elements
        : undefined;

    if (!named) {
      // a side-effect import, a default or namespace import, `export *`: the entry as a whole
      if (whole === undefined) continue;
      if (whole === null) {
        note(statement, from, from, `nothing replaces this entry: see each API's row`);
        continue;
      }
      rewriteString(literal, whole);
      const what = isImport && statement.importClause ? statement.importClause.getText(sf) : isImport ? "" : "*";
      if (what && index.rowsOf(from).some((r) => r.to !== whole || r.newName)) {
        note(statement, from, what, `now ${whole}; some of its names moved elsewhere or were removed: import them by name`);
      }
      continue;
    }

    const declType = declTypeOnly(ts, statement);
    const stay: Spec[] = [];
    let moved = false;
    for (const element of named) {
      const imported = (element.propertyName ?? element.name).text;
      const local = element.name.text;
      const typeOnly = element.isTypeOnly;
      const row = index.row(from, imported);
      if (!row || row.status === "removed" || !row.to) {
        stay.push({ imported, local, typeOnly });
        if (row) noteRow(element, row);
        else if (whole !== undefined) note(element, from, imported, "not in the migration map: check the new entries' exports");
        continue;
      }
      moved = true;
      const newName = row.newName ?? imported;
      let newLocal = local;
      if (newName !== imported && local === imported) {
        // keep the file working: rename its uses, or alias where a rename could clash
        if (isImport && canRename(ts, sf, element, imported, newName)) {
          renames.set(imported, newName);
          newLocal = newName;
        }
      }
      const to = row.or?.whenUses.some((n) => identifiers.has(n)) ? row.or.to : row.to;
      groupFor(isImport ? "import" : "export", to, declType, statement).specs.push({ imported: newName, local: newLocal, typeOnly });
    }
    if (moved) touched.set(statement, stay);
  }

  // ---------- 2. the declarations' new text ----------
  const replaced = new Set<TS.Node>([...touched.keys(), ...groups.filter((g) => g.mergeInto).map((g) => g.home)]);
  for (const decl of replaced) {
    const isImport = ts.isImportDeclaration(decl);
    const literal = (decl as TS.ImportDeclaration | TS.ExportDeclaration).moduleSpecifier as TS.StringLiteral;
    const text = decl.getText(sf);
    const quote = literal.getText(sf)[0] ?? '"';
    const semi = text.endsWith(";") ? ";" : "";
    const indent = indentOf(code, decl.getStart(sf));
    const declType = declTypeOnly(ts, decl as TS.ImportDeclaration | TS.ExportDeclaration);
    const parts: string[] = [];
    const stay = touched.get(decl);
    const own = groups.find((g) => g.mergeInto && g.home === decl);
    if (own) {
      // an existing declaration of a new entry: its own specifiers, then the ones joining it
      parts.push(
        render(
          own.kind,
          [...specsOf(ts, decl as TS.ImportDeclaration | TS.ExportDeclaration), ...own.specs],
          own.module,
          own.typeOnly,
          quote,
          semi,
          indent,
        ),
      );
    } else if (stay?.length) {
      parts.push(render(isImport ? "import" : "export", stay, literal.text, declType, quote, semi, indent));
    }
    for (const group of groups) {
      if (group.home === decl && !group.mergeInto)
        parts.push(render(group.kind, group.specs, group.module, group.typeOnly, quote, semi, indent));
    }
    if (parts.length) edits.push({ start: decl.getStart(sf), end: decl.getEnd(), text: parts.join(`\n${indent}`) });
    else edits.push(removeStatement(code, decl.getStart(sf), decl.getEnd()));
  }

  // ---------- 3. renamed names' uses, other references to the old entries ----------
  const visit = (node: TS.Node): void => {
    if (ts.isIdentifier(node) && renames.has(node.text) && isReference(ts, node)) {
      edits.push({ start: node.getStart(sf), end: node.getEnd(), text: renames.get(node.text) as string });
    }
    const literal = moduleStringOf(ts, node);
    if (literal && !handled.has(literal.getStart(sf)) && index.isOld(literal.text)) {
      const whole = index.moduleOf(literal.text);
      if (whole) rewriteString(literal, whole);
      else if (whole === null) note(literal, literal.text, literal.text, "nothing replaces this entry: see each API's row");
    } else if (ts.isStringLiteralLike(node) && !handled.has(node.getStart(sf)) && index.isOld(node.text) && !isModuleSpecifier(ts, node)) {
      const whole = index.moduleOf(node.text);
      if (whole !== undefined)
        note(
          node,
          node.text,
          `"${node.text}"`,
          whole ? `a string names the old entry: ${whole} (package ${packageOf(whole)})` : "a string names a removed entry",
        );
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  // ---------- 4. apply ----------
  edits.sort((a, b) => b.start - a.start);
  let out = code;
  for (const edit of edits) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  notes.sort((a, b) => a.line - b.line);
  return { code: out, changed: out !== code, notes, packages: packagesIn(ts, out, fileName, kind) };
}

/** Whether a declaration is `import type` / `export type` as a whole. */
function declTypeOnly(ts: TypeScript, decl: TS.ImportDeclaration | TS.ExportDeclaration): boolean {
  return ts.isImportDeclaration(decl) ? !!decl.importClause?.isTypeOnly : decl.isTypeOnly;
}

function specsOf(ts: TypeScript, decl: TS.ImportDeclaration | TS.ExportDeclaration): Spec[] {
  const bindings = ts.isImportDeclaration(decl) ? decl.importClause?.namedBindings : decl.exportClause;
  if (!bindings || !("elements" in bindings)) return [];
  return [...bindings.elements].map((e) => ({ imported: (e.propertyName ?? e.name).text, local: e.name.text, typeOnly: e.isTypeOnly }));
}

/** `import { a, type B as C } from "x";`, on several lines past the formatter's width (140). */
function render(
  kind: "import" | "export",
  specs: Spec[],
  module: string,
  typeOnly: boolean,
  quote: string,
  semi: string,
  indent: string,
): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const s of specs) {
    const key = `${s.imported} ${s.local}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(`${s.typeOnly && !typeOnly ? "type " : ""}${s.imported}${s.local !== s.imported ? ` as ${s.local}` : ""}`);
  }
  const head = `${kind} ${typeOnly ? "type " : ""}`;
  const tail = ` from ${quote}${module}${quote}${semi}`;
  const line = `${head}{ ${items.join(", ")} }${tail}`;
  if (indent.length + line.length <= 140) return line;
  return `${head}{\n${items.map((i) => `${indent}  ${i},`).join("\n")}\n${indent}}${tail}`;
}

function indentOf(code: string, pos: number): string {
  const lineStart = code.lastIndexOf("\n", pos - 1) + 1;
  return /^[ \t]*/.exec(code.slice(lineStart, pos))?.[0] ?? "";
}

/** Removes a statement and its line when nothing else is on it. */
function removeStatement(code: string, start: number, end: number): Edit {
  const lineStart = code.lastIndexOf("\n", start - 1) + 1;
  let lineEnd = code.indexOf("\n", end);
  if (lineEnd === -1) lineEnd = code.length;
  if (code.slice(lineStart, start).trim() === "" && code.slice(end, lineEnd).trim() === "") {
    return { start: lineStart, end: Math.min(lineEnd + 1, code.length), text: "" };
  }
  return { start, end, text: "" };
}

/**
 * Whether the file's uses of an imported name can be renamed: no other binding or use of the new name, and the old
 * name is never declared again, exported by name or written as a shorthand property (those keep an alias).
 */
function canRename(ts: TypeScript, sf: TS.SourceFile, specifier: TS.Node, oldName: string, newName: string): boolean {
  let ok = true;
  const visit = (node: TS.Node): void => {
    if (!ok) return;
    if (ts.isIdentifier(node) && node !== (specifier as TS.ImportSpecifier).name) {
      if (node.text === newName) ok = false;
      else if (node.text === oldName) {
        const parent = node.parent;
        if (
          ts.isShorthandPropertyAssignment(parent) ||
          ts.isExportSpecifier(parent) ||
          ts.isImportSpecifier(parent) ||
          isDeclarationName(ts, node)
        )
          ok = false;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return ok;
}

function isDeclarationName(ts: TypeScript, node: TS.Identifier): boolean {
  const parent = node.parent as TS.Node & { name?: TS.Node };
  if (parent.name !== node) return false;
  return (
    ts.isVariableDeclaration(parent) ||
    ts.isFunctionDeclaration(parent) ||
    ts.isFunctionExpression(parent) ||
    ts.isClassDeclaration(parent) ||
    ts.isClassExpression(parent) ||
    ts.isParameter(parent) ||
    ts.isBindingElement(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) ||
    ts.isEnumDeclaration(parent) ||
    ts.isModuleDeclaration(parent) ||
    ts.isTypeParameterDeclaration(parent) ||
    ts.isImportClause(parent) ||
    ts.isNamespaceImport(parent)
  );
}

/** Whether an identifier reads a binding (not a property name, a key or a declaration). */
function isReference(ts: TypeScript, node: TS.Identifier): boolean {
  const parent = node.parent;
  if (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false;
  if (ts.isJsxAttribute(parent)) return false;
  if (isDeclarationName(ts, node)) return false;
  const named = parent as TS.Node & { name?: TS.Node };
  if (
    named.name === node &&
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isGetAccessorDeclaration(parent) ||
      ts.isSetAccessorDeclaration(parent) ||
      ts.isEnumMember(parent) ||
      ts.isPropertyAccessExpression(parent))
  ) {
    return false;
  }
  return true;
}

/** The module string of `import("x")`, `require("x")`, `vi.mock("x")`, `typeof import("x")`, `declare module "x"`. */
function moduleStringOf(ts: TypeScript, node: TS.Node): TS.StringLiteralLike | undefined {
  if (ts.isCallExpression(node)) {
    const arg = node.arguments[0];
    if (!arg || !ts.isStringLiteralLike(arg)) return undefined;
    const callee = node.expression;
    if (callee.kind === ts.SyntaxKind.ImportKeyword) return arg;
    if (ts.isIdentifier(callee) && callee.text === "require") return arg;
    if (ts.isPropertyAccessExpression(callee) && /^(mock|doMock|unmock|doUnmock|importActual|importMock|resolve)$/.test(callee.name.text))
      return arg;
    return undefined;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal))
    return node.argument.literal;
  if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) return node.name;
  return undefined;
}

function isModuleSpecifier(ts: TypeScript, node: TS.Node): boolean {
  const parent = node.parent;
  return (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) && parent.moduleSpecifier === node;
}

/** The `@webmcp-agents/*` packages a file imports. */
function packagesIn(ts: TypeScript, code: string, fileName: string, kind: TS.ScriptKind): Set<string> {
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind);
  const found = new Set<string>();
  const visit = (node: TS.Node): void => {
    const literal =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier
        ? node.moduleSpecifier
        : moduleStringOf(ts, node);
    if (literal && ts.isStringLiteralLike(literal) && literal.text.startsWith("@webmcp-agents/")) found.add(packageOf(literal.text));
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
