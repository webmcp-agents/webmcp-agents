import { defineConfig } from "tsdown";

export default defineConfig({
  // The agent server, its Vite plugin (dev only) and its test kit. Every provider SDK and OpenTelemetry package is an
  // optional peer loaded by a literal `import()` when it is configured.
  entry: {
    index: "src/index.ts",
    vite: "src/vite/index.ts",
    testing: "src/testing/index.ts",
  },
  format: "esm",
  // Node 22+, Bun, Deno and edge runtimes: no platform shims (`node:` built-ins are read through
  // `process.getBuiltinModule` where an edge runtime has none).
  platform: "neutral",
  deps: { neverBundle: [/^node:/] },
  dts: true,
  publint: true,
});
