import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
// The testing kit's config helper, from source: Vite loads a config with Node's resolution, where the
// `@webmcp-agents/source` condition does not apply.
import { webAgentsProject } from "../testing/src/vitest.ts";

// The chat renders here from source: its inlined libraries (and the realtime providers it loads for the agent server's
// voice mode) are pre-bundled, or Vite discovers them mid-run and reloads the test ("Failed to fetch dynamically
// imported module").
const chatDeps = [
  "react-aria-components",
  "react-aria",
  "class-variance-authority",
  "tailwind-merge",
  "@ai-sdk/openai",
  "@ai-sdk/google",
].map((dep) => `@webmcp-agents/chat > ${dep}`);

// No test downloads a model, opens a real microphone or calls a provider (D40): workers take an injected kit, capture
// takes a synthetic MediaStream, endpoints are stubbed.
export default defineConfig({
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions] },
  // Node tests that load another workspace package at runtime (chat, the testing kit) read its source, not its dist
  ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } },
  test: {
    projects: [
      webAgentsProject("unit", { name: "voice:node", include: ["test/**/*.test.ts"] }),
      webAgentsProject("browser", {
        name: "voice:browser",
        include: ["test/**/*.browser.test.{ts,tsx}"],
        exclude: ["test/**/*.chat.browser.test.{ts,tsx}"],
        // a page with no WebMCP: these tests drive audio, not tools. Audio that needs a gesture starts from a
        // `userEvent` click (trusted), as the person's press would.
        setupFiles: ["@webmcp-agents/testing/matchers"],
        optimizeDeps: { include: chatDeps },
      }),
      // voice mode through the chat (`*.chat.browser.test`): the full kit setup, with WebMCP (the polyfill), page tools
      // and the guard that fails a test leaving a call running
      webAgentsProject("browser", {
        name: "voice:chat",
        include: ["test/**/*.chat.browser.test.{ts,tsx}"],
        optimizeDeps: { include: chatDeps },
      }),
    ],
  },
});
