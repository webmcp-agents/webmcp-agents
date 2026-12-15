import type { ObservabilityConfig } from "@webmcp-agents/server";

// Two destinations, each with its own URL and key. The env's headers
// never reach a target that has its own URL.
export const telemetry: ObservabilityConfig = {
  exporters: [
    {
      endpoint: "https://otel.example.com",
      headers: { "x-api-key": process.env.OTEL_KEY ?? "" },
    },
    {
      endpoints: {
        traces: "https://traces.example.com/ingest?tenant=acme",
      },
      protocol: "http/protobuf",
    },
  ],
};
