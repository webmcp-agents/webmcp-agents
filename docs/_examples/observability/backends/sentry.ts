import type { ObservabilityConfig } from "@webmcp-agents/server";

// Nothing to pass: Sentry's provider is found and used.
export const telemetry: ObservabilityConfig = {
  // Sentry groups AI spans into conversations by this key.
  metadataMapping: {
    "webmcp.conversation.id": "gen_ai.conversation.id",
  },
};
