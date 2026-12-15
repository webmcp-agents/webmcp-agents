import type { ObservabilityConfig } from "@webmcp-agents/server";

// The same telemetry, written out: every value the env would give.
export const telemetry: ObservabilityConfig = {
  serviceName: "field-store",
  sampling: { type: "ratio", probability: 0.2 },
  exporters: [
    {
      endpoint: "https://otel.example.com",
      protocol: "http/protobuf",
      headers: { "x-api-key": process.env.OTEL_KEY ?? "" },
    },
  ],
  resourceAttributes: {
    "deployment.environment": process.env.NODE_ENV ?? "development",
  },
};
