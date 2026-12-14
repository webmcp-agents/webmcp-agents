import { PostHogTraceExporter } from "@posthog/ai/otel";
import type { ObservabilityConfig } from "@webmcp-agents/server";

export const telemetry: ObservabilityConfig = {
  exporters: [
    new PostHogTraceExporter({
      projectToken: process.env.POSTHOG_PROJECT_TOKEN ?? "",
      host: "https://us.i.posthog.com",
    }),
  ],
  // PostHog derives its session from this key.
  metadataMapping: {
    "webmcp.conversation.id": "gen_ai.conversation.id",
  },
};
