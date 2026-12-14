import { defineConfig } from "tsdown";
import { buildCss } from "./scripts/build-css.mjs";

export default defineConfig({
  // One build for the browser entry and the server/vite entries: everything platform-specific is external.
  entry: {
    index: "src/index.ts",
    agent: "src/agent.ts",
    server: "src/server/index.ts",
    vite: "src/vite/index.ts",
    // the UI catalog: opt-in, so the components never reach `index.js` (scripts/check-build.mjs checks)
    ui: "src/ui/index.ts",
    // one entry per locale, so a page ships only the ones it imports
    "locales/ar": "src/locales/ar.ts",
    "locales/es": "src/locales/es.ts",
    // theme presets: one entry each, so a page that does not use one ships none of its values
    "themes/dga": "src/themes/dga.ts",
  },
  format: "esm",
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
  plugins: [reactSyncExternalStore()],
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
