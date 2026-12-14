import type { ObservabilityConfig } from "@webmcp-agents/server";

// Copy the conversation id to the key your backend groups by. The
// copy is exported raw: map ids, never content.
export const telemetry: ObservabilityConfig = {
  metadataMapping: { "webmcp.conversation.id": "session.id" },
};
