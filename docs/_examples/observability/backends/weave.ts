import type { ObservabilityConfig } from "@webmcp-agents/server";

// The endpoint, key and protocol come from the environment.
export const telemetry: ObservabilityConfig = {
  // Weave files traces under this entity and project.
  resourceAttributes: {
    "wandb.entity": "my-team",
    "wandb.project": "field-store",
  },
  // Weave groups turns into threads by this key.
  metadataMapping: { "webmcp.conversation.id": "wandb.thread_id" },
};
