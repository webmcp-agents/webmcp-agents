/** The shipped locales (R-CHAT-6: a shipped locale): complete, translated, and their own entries. */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en } from "../../src/chat/customize/en";
import { CHAT_ERROR_CODES } from "@webmcp-agents/core/internal";
import type { ChatMessages } from "../../src/chat/customize/types";
import { ar } from "../../src/chat/locales/ar";
import { es } from "../../src/chat/locales/es";

const src = fileURLToPath(new URL("../../src/", import.meta.url));

/** Every leaf of a catalog, by path. */
function leaves(value: unknown, path = ""): [string, unknown][] {
  if (typeof value !== "object" || value === null) return [[path, value]];
  return Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
}

/** A value with no words of its own: only placeholders, punctuation and spaces ("{formatted}", ""). */
const wordless = (value: unknown): boolean => typeof value === "string" && !/\p{L}/u.test(value.replace(/\{[^}]*\}/g, ""));

/** Values that are the same word in English, on purpose, by locale and key, with the reason. */
const SAME_ON_PURPOSE: Record<string, Record<string, string>> = {
  // "No" is Spanish for "no" (the answer under a yes/no form field); "Error" is Spanish for "error" (a failed step)
  es: { "ui.no": "No", "step.error": "Error" },
};

describe.each([
  ["ar", ar],
  ["es", es],
] as [string, ChatMessages][])("the %s catalog", (name, catalog) => {
  it("has exactly English's keys (a missing one is also a compile error: `satisfies ChatMessages`)", () => {
    expect(leaves(catalog).map(([k]) => k)).toEqual(leaves(en).map(([k]) => k));
  });

  it("words every error code, the model call's four included (D18)", () => {
    for (const code of CHAT_ERROR_CODES) expect(catalog.errors[code], code).toMatch(/\p{L}/u);
  });

  it("translates every string: no value equals English by accident", () => {
    const english = new Map(leaves(en));
    const same = leaves(catalog).filter(
      ([k, v]) => typeof v === "string" && !wordless(v) && v === english.get(k) && SAME_ON_PURPOSE[name]?.[k] !== v,
    );
    expect(same).toEqual([]);
  });

  it("keeps every placeholder English has", () => {
    const english = new Map(leaves(en));
    for (const [key, value] of leaves(catalog)) {
      const from = english.get(key);
      if (typeof value !== "string" || typeof from !== "string") continue;
      const names = (s: string) => [...s.matchAll(/\{(\w+)[},]/g)].map((m) => m[1]).sort();
      expect(names(value), key).toEqual(names(from));
    }
  });
});

describe("tree shaking", () => {
  /** Every module `file` reaches through relative imports. */
  function graph(file: string, seen = new Set<string>()): Set<string> {
    if (seen.has(file)) return seen;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/(?:import|export)\s[^"']*?from\s+["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g)) {
      const spec = m[1] ?? m[2]!;
      // type-only imports never reach the bundle
      if (/^(?:import|export)\s+type\s/.test(m[0])) continue;
      const base = resolve(dirname(file), spec);
      const found = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((p) => {
        try {
          return readFileSync(p) && true;
        } catch {
          return false;
        }
      });
      if (found) graph(found, seen);
    }
    return seen;
  }

  it("the headless root never imports a locale, so a page that does not import one does not ship it (R-CHAT-6)", () => {
    const reached = [...graph(join(src, "index.ts"))].map((f) => f.slice(src.length));
    expect(reached.length).toBeGreaterThan(2); // the walk followed the root's imports (it is small since the tiers, D22)
    expect(reached.filter((f) => f.startsWith("chat/locales/"))).toEqual([]);
  });

  it("every locale is a named export of /chat, which ships no side effects, so a bundler drops the ones a page does not import (R-PKG-14)", () => {
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8")) as {
      exports: Record<string, Record<string, string>>;
      sideEffects: string[] | boolean;
    };
    expect(pkg.exports["./chat"]?.["@webmcp-agents/source"]).toBe("./src/chat/index.ts");
    expect(pkg.sideEffects === false || (Array.isArray(pkg.sideEffects) && !pkg.sideEffects.some((f) => f.includes("locales")))).toBe(true);
    const chat = readFileSync(join(src, "chat/index.ts"), "utf8");
    expect(chat).toContain('export { ar } from "./locales/ar";');
    expect(chat).toContain('export { es } from "./locales/es";');
    for (const locale of ["ar", "es"]) {
      const code = readFileSync(join(src, `chat/locales/${locale}.ts`), "utf8");
      expect(code.match(/^import (?!type ).*$/gm) ?? [], locale).toEqual([]);
    }
  });
});
