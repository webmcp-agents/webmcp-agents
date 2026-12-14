import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint and key come from the environment.
export const telemetry: ObservabilityConfig = {
  // LLM Observability builds sessions from this key.
  metadataMapping: {
    "webmcp.conversation.id": "gen_ai.conversation.id",
  },
};
