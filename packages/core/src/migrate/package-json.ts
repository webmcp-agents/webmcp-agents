/**
 * A package.json's dependencies on the 0.8 packages, moved to `core`, `client` and `server`: each old package becomes
 * the new ones the code imports (or its first replacement when the code says nothing), in the same field and place.
 */
import type { MigrationIndex } from "./map";

const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;

/** A migrated package.json. */
export interface PackageJsonResult {
  text: string;
  changed: boolean;
  /** `old → new, new` per replaced dependency. */
  replaced: string[];
}

/**
 * Rewrites a package.json's text. `used` is what the package's source imports after migration; `version` the range
 * for a new dependency (an old one on `workspace:` keeps its own).
 */
export function migratePackageJson(index: MigrationIndex, text: string, used: Set<string>, version: string): PackageJsonResult {
  const json = JSON.parse(text) as Record<string, unknown>;
  const replaced: string[] = [];
  const has = (field: string, name: string) => !!(json[field] as Record<string, string> | undefined)?.[name];
  for (const field of FIELDS) {
    const deps = json[field] as Record<string, string> | undefined;
    if (!deps || typeof deps !== "object") continue;
    const keys = Object.keys(deps);
    if (!keys.some((k) => k in index.map.packages)) continue;
    const sorted = keys.every((k, i) => i === 0 || (keys[i - 1] as string).localeCompare(k) <= 0);
    const next: [string, string][] = [];
    const placed = new Set(keys.filter((k) => !(k in index.map.packages)));
    for (const [name, range] of Object.entries(deps)) {
      const candidates = index.map.packages[name];
      if (!candidates) {
        next.push([name, range]);
        continue;
      }
      const chosen = candidates.filter((c) => used.has(c));
      const targets = chosen.length ? chosen : candidates.slice(0, 1);
      const value = range.startsWith("workspace:") ? range : `^${version}`;
      const added: string[] = [];
      for (const target of targets) {
        // a dependency already declared (here, or as a runtime dependency) stays as it is
        if (placed.has(target) || (field !== "dependencies" && has("dependencies", target))) continue;
        placed.add(target);
        next.push([target, value]);
        added.push(target);
      }
      replaced.push(`${field}: ${name} → ${added.length ? added.join(", ") : "(already listed)"}`);
    }
    if (sorted) next.sort(([a], [b]) => a.localeCompare(b));
    json[field] = Object.fromEntries(next);
  }
  if (!replaced.length) return { text, changed: false, replaced };
  const indent = /^[ \t]+(?=")/m.exec(text)?.[0] ?? "  ";
  const out = JSON.stringify(json, null, indent) + (text.endsWith("\n") ? "\n" : "");
  return { text: out, changed: out !== text, replaced };
}
