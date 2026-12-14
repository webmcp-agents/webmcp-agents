/**
 * The migration map (`scripts/migration/map.json`, D23): every public API of the 0.8 packages that moved, was renamed
 * or was removed. The codemod reads it, and so does the docs' migration table, so the two never disagree.
 */
import data from "../../../../scripts/migration/map.json" with { type: "json" };

/** One changed export of an old entry. */
export interface MigrationRow {
  /** `moved`: same name, new entry. `renamed`: new entry and name. `removed`: no export replaces it one to one. */
  status: "moved" | "renamed" | "removed";
  /** The old entry, e.g. `@webmcp-agents/chat`. */
  from: string;
  /** The old export's name. */
  name: string;
  /** The new entry (moved, renamed). */
  to?: string;
  /** The new name (renamed). */
  newName?: string;
  /** A type-only export. */
  type?: boolean;
  /** Another new entry, for a file that uses any of these names (the old kit's `test` with the `runs` / `spans` fixtures). */
  or?: { to: string; whenUses: string[] };
  /** What to write instead (removed). */
  use?: string;
  /** The anchor of the migration page's section (removed). */
  docs?: string;
}

/** The whole map. */
export interface MigrationMap {
  /** The migration page; a row's `docs` is an anchor on it. */
  docs: string;
  /** An old entry's new entry, for imports that name no export (side effects, `import * as`, `import()`); `null`: none. */
  modules: Record<string, string | null>;
  /** An old package's possible replacements, in order of preference; package.json keeps those the code imports. */
  packages: Record<string, string[]>;
  rows: MigrationRow[];
}

/** The map shipped with this version. */
export const MIGRATION_MAP = data as MigrationMap;

/** The map with its lookups. */
export interface MigrationIndex {
  map: MigrationMap;
  /** The row for an old entry's export, if it changed. */
  row(from: string, name: string): MigrationRow | undefined;
  /** Whether imports of this entry may need a change. */
  isOld(spec: string): boolean;
  /** The entry an old entry as a whole moved to: a string, `null` (removed), or `undefined` (unchanged). */
  moduleOf(spec: string): string | null | undefined;
  /** Every row of an old entry. */
  rowsOf(spec: string): MigrationRow[];
  /** The link to a removed row's section. */
  link(row: MigrationRow): string;
}

/** Builds the lookups over a map. */
export function indexMap(map: MigrationMap = MIGRATION_MAP): MigrationIndex {
  const byKey = new Map<string, MigrationRow>();
  const byModule = new Map<string, MigrationRow[]>();
  for (const row of map.rows) {
    byKey.set(`${row.from}\0${row.name}`, row);
    const list = byModule.get(row.from) ?? [];
    list.push(row);
    byModule.set(row.from, list);
  }
  return {
    map,
    row: (from, name) => byKey.get(`${from}\0${name}`),
    isOld: (spec) => spec in map.modules || byModule.has(spec),
    moduleOf: (spec) => (spec in map.modules ? map.modules[spec] : undefined),
    rowsOf: (spec) => byModule.get(spec) ?? [],
    link: (row) => (row.docs ? `${map.docs}#${row.docs}` : map.docs),
  };
}

/** The package an entry belongs to: `@webmcp-agents/client/react` → `@webmcp-agents/client`. */
export function packageOf(spec: string): string {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? spec);
}
