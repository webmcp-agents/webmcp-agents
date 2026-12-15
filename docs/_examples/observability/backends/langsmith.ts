import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint, headers and protocol come from the environment.
export const telemetry: ObservabilityConfig = {
  // LangSmith groups traces into threads by this key.
  metadataMapping: {
    "webmcp.conversation.id": "langsmith.trace.session_id",
  },
};
