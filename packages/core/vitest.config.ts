import react from "@vitejs/plugin-react";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
// The testing kit's config helper, from source: Vite loads a config with Node's resolution, where the
// `@webmcp-agents/source` condition does not apply, and core's tests must run with nothing built.
import { webAgentsProject } from "./src/testing/vitest.ts";

/** Pages that start without the polyfill: one loads it itself, one stands in a "native" document.modelContext. */
const NO_WEBMCP = ["src/web-agents.polyfill.browser.test.ts", "src/web-agents.native.browser.test.ts"];

export default defineConfig({
  // the kit's own tests mount React elements
  plugins: [react()],
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions], dedupe: ["react", "react-dom"] },
  // Node tests load the kit from source, and the kit imports this package by name: without the condition that is
  // `dist`, which a fresh checkout (CI: `test` never waits for `build`) does not have.
  ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } },
  test: {
    projects: [
      webAgentsProject("unit", { name: "core:unit", include: ["src/**/*.test.ts", "test/**/*.test.{ts,tsx}"] }),
      // Core's own tests measure the cursor's motion: keep it (the kit's default snaps it).
      webAgentsProject("browser", {
        name: "core:browser",
        include: ["src/**/*.browser.test.ts"],
        exclude: NO_WEBMCP,
        motion: "full",
        // Browser tests define tools with zod: a dependency discovered mid-run reloads Vite and the test with it.
        optimizeDeps: { include: ["zod"] },
      }),
      // Pages without WebMCP: only the matchers, so nothing installs the polyfill before the test does.
      webAgentsProject("browser", {
        name: "core:browser:no-webmcp",
        include: [...NO_WEBMCP, "test/testing/no-webmcp.browser.check.ts"],
        setupFiles: ["@webmcp-agents/core/testing/matchers"],
        motion: "full",
        optimizeDeps: { include: ["zod"] },
      }),
    ],
  },
});
