import { getSecret } from "astro:env/server";
import type { ObservabilityConfig } from "@webmcp-agents/server";

// The agent server's telemetry. getSecret reads .env.local in
// development and the server's environment in production.
export const telemetry: ObservabilityConfig = {
  serviceName: "field-store",
  env: {
    OTEL_EXPORTER_OTLP_ENDPOINT: getSecret(
      "OTEL_EXPORTER_OTLP_ENDPOINT",
    ),
    OTEL_EXPORTER_OTLP_HEADERS: getSecret("OTEL_EXPORTER_OTLP_HEADERS"),
  },
};
