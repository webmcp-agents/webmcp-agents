import type { ObservabilityConfig } from "@webmcp-agents/server";

// The app also registered @ai-sdk/otel itself. By default ("dedupe")
// the chat's calls leave it out, so each step is one span; "keep"
// records every step twice, once by each.
export const telemetry: ObservabilityConfig = {
  appIntegrations: "keep",
};
