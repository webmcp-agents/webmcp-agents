// The telemetry peers are optional: an app with telemetry off installs none of them, so no bundler may be asked to
// resolve one at build time (Next.js fails `next build` on a missing package, even inside an `import()` that never runs).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "vitest";
import pkg from "../../package.json" with { type: "json" };

const src = join(import.meta.dirname, "../../src");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : [],
  );

// Every optional peer but the provider SDKs (an app installs the one its model names; they are still bundled).
const TELEMETRY_PEERS = Object.entries(pkg.peerDependenciesMeta)
  .filter(([name, meta]) => meta.optional && (name.startsWith("@opentelemetry/") || name === "@ai-sdk/otel"))
  .map(([name]) => name);
const IGNORED = /import\(\s*\/\* webpackIgnore: true \*\/\s*\/\* turbopackIgnore: true \*\/\s*\/\* @vite-ignore \*\/\s*$/;

test("the telemetry peers are the five the layer loads", () => {
  expect(TELEMETRY_PEERS.sort()).toEqual([
    "@ai-sdk/otel",
    "@opentelemetry/api",
    "@opentelemetry/exporter-trace-otlp-grpc",
    "@opentelemetry/exporter-trace-otlp-proto",
    "@opentelemetry/sdk-trace",
  ]);
});

test("no telemetry peer is imported where a bundler resolves it", () => {
  const problems: string[] = [];
  for (const file of files(src)) {
    const text = readFileSync(file, "utf8");
    const at = relative(src, file);
    for (const peer of TELEMETRY_PEERS) {
      const quoted = new RegExp(`["']${peer.replace(/[/.]/g, "\\$&")}["']`, "g");
      for (const m of text.matchAll(quoted)) {
        const before = text.slice(0, m.index);
        const line = before.slice(before.lastIndexOf("\n") + 1);
        if (/^\s*(\/\/|\*)/.test(line)) continue; // a comment
        if (/import type\b|export type\b|typeof import\(\s*$/.test(line) || /^\s*\|?\s*$/.test(line)) continue; // types, the Peer union
        if (/^\s*"[^"]+":\s*\(\) =>\s*$/.test(line) || line.endsWith(": ")) continue; // a record key
        if (!/import\(/.test(line)) {
          if (/\bfrom\s*$/.test(line) || /\brequire\(\s*$/.test(line)) problems.push(`${at}: a static import of ${peer}`);
          continue;
        }
        if (!IGNORED.test(before.slice(before.lastIndexOf("import("))))
          problems.push(`${at}: import("${peer}") without the bundler-ignore comments`);
      }
    }
  }
  expect(problems).toEqual([]);
});
