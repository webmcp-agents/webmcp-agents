import {
  createLocalLLM,
  createPromptApiProvider,
} from "@webmcp-agents/local-agent";

// Chrome's built-in model only, with no download fallback.
export const chromeOnly = createLocalLLM({
  providers: [createPromptApiProvider()],
  label: "Chrome AI",
});
