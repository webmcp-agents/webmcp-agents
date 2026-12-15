import { globSync } from "node:fs";
import { basename, dirname, posix, relative } from "node:path";
import { defineConfig } from "tsdown";
import { buildCss } from "./scripts/build-css.mjs";

/**
 * Every Web Worker in the package: a file named `<name>.worker.ts` (the on-device model's, transcriber's and
 * speaker's), built as `dist/<name>.worker.js`. Found by name, so a feature that adds a worker adds only the file.
 */
const workers = Object.fromEntries(globSync("src/**/*.worker.ts").map((file) => [basename(file, ".ts"), file]));

/** `new URL("./<name>.worker.ts", import.meta.url)` in source (Vite bundles the worker in dev and in apps). */
const WORKER_SOURCE = /new URL\("\.\/([\w-]+)\.worker\.ts", import\.meta\.url\)/g;

export default defineConfig({
  // One entry per feature, so a page ships only what it imports: the catalog (`ui`), a theme preset, voice, the
  // on-device agent and the telemetry layer each load their optional peers only there.
  entry: {
    index: "src/index.ts",
    react: "src/react/index.ts",
    chat: "src/chat/index.ts",
    // the UI catalog: opt-in, so the components never reach `chat.js` (scripts/check-build.mjs checks)
    ui: "src/chat/ui/index.ts",
    // theme presets: one entry each, so a page that does not use one ships none of its values
    "themes/dga": "src/chat/themes/dga.ts",
    tools: "src/tools/index.ts",
    voice: "src/voice/index.ts",
    "voice/local": "src/voice/entries/local.ts",
    "voice/realtime": "src/voice/entries/realtime.ts",
    local: "src/local/index.ts",
    telemetry: "src/telemetry/index.ts",
    "telemetry/semconv": "src/telemetry/semconv.ts",
    devtools: "src/devtools/index.ts",
    testing: "src/testing/index.ts",
    // not an export: its own file, so the `sideEffects` entry that keeps it names one stable path
    "agent-runner": "src/chat/session/agent-runner.ts",
    ...workers,
  },
  format: "esm",
  // `neutral`, not `browser`: `browser` replaces `process.env.NODE_ENV` at library build time, and the provider's
  // devtools branch must stay for the app's bundler to drop.
  platform: "neutral",
  dts: true,
  deps: {
    neverBundle: [/^node:/],
    // The primitives' libraries are devDependencies inlined into `dist` (design D2): an app installs nothing, and the
    // copy's React contexts stay private, so an app's own React Aria of another version never meets this one.
    alwaysBundle: [
      /^react-aria-components(\/|$)/,
      /^react-aria(\/|$)/,
      /^react-stately(\/|$)/,
      /^@react-aria\//,
      /^@react-stately\//,
      /^@react-types\//,
      /^@internationalized\//,
      /^@swc\/helpers(\/|$)/,
      /^class-variance-authority(\/|$)/,
      /^tailwind-merge(\/|$)/,
      /^clsx(\/|$)/,
      /^client-only$/,
    ],
  },
  // `dist/chat.css` is compiled by scripts/build-css.mjs before the bundle (publint checks that every export,
  // `./chat.css` included, exists), so the clean step leaves it alone.
  clean: ["dist/**", "!dist/chat.css"],
  hooks: {
    "build:prepare": async () => {
      await buildCss();
    },
  },
  plugins: [reactSyncExternalStore(), workerUrl()],
  publint: true,
});

/**
 * React Aria's landmark code imports `use-sync-external-store/shim`, a CommonJS module that calls `require("react")`.
 * Inlined into ESM with React external, that `require` throws in a browser bundle that has none (Vite, Rolldown: found
 * by the consumer check). React 18 and later, the only ones the peer range allows, export `useSyncExternalStore`
 * themselves, so the shim resolves to React's own.
 */
function reactSyncExternalStore() {
  const id = "\0web-agents:use-sync-external-store";
  return {
    name: "web-agents:use-sync-external-store",
    resolveId(source: string) {
      return /^use-sync-external-store\/shim(\/index\.js)?$/.test(source) ? id : null;
    },
    load(loaded: string) {
      return loaded === id ? 'export { useSyncExternalStore } from "react";' : null;
    },
  };
}

/** The build emits every worker at `dist/<name>.worker.js`: point each `new URL(…)` there, from the chunk that holds it. */
function workerUrl() {
  return {
    name: "web-agents:worker-url",
    renderChunk(code: string, chunk: { fileName: string }) {
      if (!WORKER_SOURCE.test(code)) return null;
      WORKER_SOURCE.lastIndex = 0;
      const up = relative(dirname(chunk.fileName), ".").split(/[\\/]/).filter(Boolean).join(posix.sep);
      const prefix = up ? `${up}/` : "./";
      return code.replace(WORKER_SOURCE, `new URL("${prefix}$1.worker.js", import.meta.url)`);
    },
  };
}
