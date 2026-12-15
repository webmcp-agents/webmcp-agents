import { defineConfig } from "tsdown";

export default defineConfig({
  // The polyfill is its own entry: `loadWebMCPPolyfill` reaches it by dynamic import, so it is a separate chunk that
  // browsers with WebMCP never download, and `@webmcp-agents/core/polyfill` imports it directly.
  // `redact` too: the client's chat, devtools and telemetry import it; the main entry never does (only the control
  // check and `mask`, which the visuals share with it).
  // `agent-server` too: the browser's side of the agent server (manifest, session, routes, the replaced-API warning);
  // the cursor's bundle carries none of it.
  // `agent` and `internal` are what the client and the server share (agent definitions; the chat's wire protocol and
  // the telemetry conventions). The `testing/*` entries are the Vitest kit, one file each.
  entry: {
    index: "src/index.ts",
    "agent/index": "src/agent/index.ts",
    "internal/index": "src/internal/index.ts",
    "polyfill/index": "src/polyfill/index.ts",
    "polyfill/auto": "src/polyfill/auto.ts",
    "redact/index": "src/redact/index.ts",
    "agent-server/index": "src/agent-server/index.ts",
    "testing/index": "src/testing/index.ts",
    "testing/internal": "src/testing/internal.ts",
    "testing/matchers": "src/testing/matchers.ts",
    "testing/setup": "src/testing/setup.ts",
    "testing/vitest": "src/testing/vitest.ts",
    "testing/playwright": "src/testing/playwright/index.ts",
    "testing/telemetry": "src/testing/telemetry/index.ts",
    // the codemod (`webmcp-agents-migrate`, the package's bin): Node only, with the migration map inlined
    "migrate/index": "src/migrate/index.ts",
  },
  format: "esm",
  // The kit runs in Node (config, unit tests, Playwright) and in the browser: no platform shims. Core reads no
  // `process.env`, so nothing is replaced at build time either.
  platform: "neutral",
  // only `testing/vitest` uses Node built-ins (it runs in the Vitest config)
  deps: { neverBundle: [/^node:/] },
  dts: true,
  // Shipped as separate files: consumers `import "@webmcp-agents/core/cursor.css"` (tsdown CSS bundling is experimental).
  // cursor-native.css (optional) holds Chrome's native WebMCP pseudo-classes, which some CSS parsers refuse.
  copy: [
    { from: "src/cursor.css", to: "dist" },
    { from: "src/cursor-native.css", to: "dist" },
  ],
  publint: true,
});
