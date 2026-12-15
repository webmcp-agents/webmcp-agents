import type { ObservabilityConfig } from "@webmcp-agents/server";

// The agent server's telemetry: it exports each model step and
// relays the page's spans at <endpoint>/telemetry. Where spans go
// is the standard OTEL_* environment (or nothing: then it is off).
export const telemetry: ObservabilityConfig = {
  serviceName: "field-store",
};
