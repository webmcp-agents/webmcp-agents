/**
 * A package.json's dependencies on the 0.8 packages, moved to `core`, `client` and `server`: each old package becomes
 * the new ones the code imports (or its first replacement when the code says nothing), in the same field and place.
 */
import type { MigrationIndex } from "./map";

const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;

/** The packages the old ones became; all three are released together. */
const NEW_PACKAGES = ["@webmcp-agents/core", "@webmcp-agents/client", "@webmcp-agents/server"] as const;

/** A migrated package.json. */
export interface PackageJsonResult {
  text: string;
  changed: boolean;
  /** `old → new, new` per replaced dependency. */
  replaced: string[];
}

/** `1.2.3` → `[1, 2, 3]`: the first version a range names, or `undefined` (`workspace:`, `latest`, a tag, a path). */
function lowestVersion(range: string): number[] | undefined {
  if (/^(workspace|link|file|npm|git|https?):/.test(range)) return undefined;
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(range);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/** True when `range` starts below `version` (an unparsable range is left alone). */
function isBelow(range: string, version: string): boolean {
  const a = lowestVersion(range);
  const b = lowestVersion(version);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return (a[i] as number) < (b[i] as number);
  return false;
}

/**
 * Rewrites a package.json's text. `used` is what the package's source imports after migration; `version` the range
 * for a new dependency (an old one on `workspace:` keeps its own). A dependency on one of the new packages already
 * listed (`core` above all, which kept its name) moves to `^version` when its range starts below it, so core, client
 * and server end on the same release.
 */
export function migratePackageJson(index: MigrationIndex, text: string, used: Set<string>, version: string): PackageJsonResult {
  const json = JSON.parse(text) as Record<string, unknown>;
  const replaced: string[] = [];
  const has = (field: string, name: string) => !!(json[field] as Record<string, string> | undefined)?.[name];
  for (const field of FIELDS) {
    const deps = json[field] as Record<string, string> | undefined;
    if (!deps || typeof deps !== "object") continue;
    for (const name of NEW_PACKAGES) {
      const range = deps[name];
      if (range === undefined || !isBelow(range, version)) continue;
      deps[name] = `^${version}`;
      replaced.push(`${field}: ${name} ${range} → ^${version}`);
    }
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
