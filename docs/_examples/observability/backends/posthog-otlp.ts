import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint and token come from the environment.
export const telemetry: ObservabilityConfig = {
  // PostHog derives its session from this key.
  metadataMapping: {
    "webmcp.conversation.id": "gen_ai.conversation.id",
  },
};
