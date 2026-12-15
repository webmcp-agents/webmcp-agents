import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
// The testing kit's config helper, from source: Vite loads a config with Node's resolution, where the
// `@webmcp-agents/source` condition does not apply.
import { webAgentsProject } from "../core/src/testing/vitest.ts";

/**
 * Pre-bundled up front: a dependency discovered mid-run reloads the optimizer and leaves two copies of React. The
 * chat's inlined libraries, the test renderer, the forms the provider tests use, the devtools' TanStack packages, and
 * the OpenTelemetry packages the server's observability loads when a test runs the agent server in the page.
 */
const deps = [
  "react-aria-components",
  "react-aria",
  "class-variance-authority",
  "tailwind-merge",
  "vitest-browser-react",
  "zod",
  "react-hook-form",
  "@hookform/resolvers/zod",
  "@tanstack/react-form",
  "react-dom/server.browser",
  "@tanstack/devtools-event-client",
  "@tanstack/react-devtools",
  "@ai-sdk/openai",
  "@ai-sdk/google",
  "@opentelemetry/api",
  "@opentelemetry/sdk-trace",
  "@webmcp-agents/server > @ai-sdk/otel",
  "@webmcp-agents/server > @opentelemetry/exporter-trace-otlp-grpc",
  "@webmcp-agents/server > @opentelemetry/exporter-trace-otlp-proto",
];
const optimizeDeps = { include: deps };

/** The provider's devtools are development-only: these tests run as `vite dev` builds the page. */
const REACT_DEVELOPMENT = "src/react/provider.devtools.browser.test.tsx";
/** Built as a production page: the devtools panel's "Reveal values" must not exist there. */
const DEVTOOLS_PRODUCTION = "src/devtools/store.production.browser.test.ts";
/** Pages without WebMCP: the provider loads the polyfill itself, the devtools start before it, so nothing installs it first. */
const NO_WEBMCP = ["src/react/provider.polyfill.browser.test.tsx", "src/devtools/store.late.browser.test.ts"];
/** Voice tests that render the chat get the kit's whole setup; the others only its matchers. */
const VOICE_CHAT = "test/voice/**/*.chat.browser.test.{ts,tsx}";

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions], dedupe: ["react", "react-dom"] },
  // Node tests load other workspace packages from source too: their `dist` is rewritten by the parallel build.
  ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } },
  test: {
    // compiles src/chat/styles/chat.css first: it is generated, not checked in
    globalSetup: ["./test/chat/global-setup.ts"],
    projects: [
      webAgentsProject("unit", {
        name: "client:node",
        include: ["test/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
        exclude: ["src/tools/**"],
        test: { testTimeout: 20_000, server: { deps: { inline: [/@opentelemetry\/api/, /@ai-sdk\/otel/] } } },
      }),
      webAgentsProject("browser", {
        name: "client:browser",
        include: ["test/**/*.browser.test.{ts,tsx}", "src/**/*.browser.test.{ts,tsx}"],
        exclude: [REACT_DEVELOPMENT, DEVTOOLS_PRODUCTION, ...NO_WEBMCP, VOICE_CHAT, "test/voice/**", "src/tools/**"],
        optimizeDeps,
      }),
      webAgentsProject("browser", {
        name: "client:browser:voice",
        include: ["test/voice/**/*.browser.test.{ts,tsx}"],
        exclude: [VOICE_CHAT],
        setupFiles: ["@webmcp-agents/core/testing/matchers"],
        optimizeDeps,
      }),
      webAgentsProject("browser", { name: "client:browser:voice-chat", include: [VOICE_CHAT], optimizeDeps }),
      webAgentsProject("browser", {
        name: "client:browser:development",
        include: [REACT_DEVELOPMENT],
        define: { "process.env.NODE_ENV": JSON.stringify("development") },
        optimizeDeps,
      }),
      webAgentsProject("browser", {
        name: "client:browser:production",
        include: [DEVTOOLS_PRODUCTION],
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        optimizeDeps,
      }),
      webAgentsProject("browser", {
        name: "client:browser:no-webmcp",
        include: NO_WEBMCP,
        setupFiles: ["@webmcp-agents/core/testing/matchers"],
        optimizeDeps,
      }),
      // the common tools: plain Vitest, no kit (they install no cursor and need no polyfill)
      {
        extends: true,
        test: {
          name: "client:tools:node",
          include: ["src/tools/**/*.test.ts"],
          exclude: ["src/tools/**/*.browser.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "client:tools:browser",
          include: ["src/tools/**/*.browser.test.ts"],
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }] },
        },
      },
    ],
  },
});
