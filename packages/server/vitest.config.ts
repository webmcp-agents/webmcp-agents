import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
// The testing kit's config helper, from source: Vite loads a config with Node's resolution, where the
// `@webmcp-agents/source` condition does not apply.
import { webAgentsProject } from "../core/src/testing/vitest.ts";

export default defineConfig({
  // Node-environment tests resolve like SSR: without the source condition, `@webmcp-agents/core` resolves to its
  // dist, which core's own build rewrites while turbo runs these tests (CI: "Failed to resolve entry").
  ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } },
  test: {
    projects: [
      webAgentsProject("unit", {
        name: "server:node",
        include: ["test/**/*.test.ts"],
        // the telemetry layer loads @ai-sdk/otel, whose @opentelemetry/api ESM build has extensionless imports
        test: { testTimeout: 20_000, server: { deps: { inline: [/@opentelemetry\/api/, /@ai-sdk\/otel/] } } },
      }),
    ],
  },
});
