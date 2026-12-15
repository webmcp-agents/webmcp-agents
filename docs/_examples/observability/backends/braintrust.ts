import { BraintrustSpanProcessor } from "@braintrust/otel";
import type { ObservabilityConfig } from "@webmcp-agents/server";

// BRAINTRUST_API_KEY comes from the environment.
export const telemetry: ObservabilityConfig = {
  spanProcessors: [
    new BraintrustSpanProcessor({ parent: "project_name:field-store" }),
  ],
};
