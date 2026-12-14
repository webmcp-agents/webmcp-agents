import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint and key come from the environment.
export const telemetry: ObservabilityConfig = {
  // Traceloop filters by any association property.
  metadataMapping: {
    "webmcp.conversation.id":
      "traceloop.association.properties.conversation_id",
  },
};
