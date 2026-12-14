import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint and key come from the environment.
export const telemetry: ObservabilityConfig = {
  // Laminar groups traces into sessions by this key.
  metadataMapping: {
    "webmcp.conversation.id": "lmnr.association.properties.session_id",
  },
};
