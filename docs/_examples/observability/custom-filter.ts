import { ATTR_CUSTOM } from "@webmcp-agents/client/telemetry/semconv";
import type { ObservabilityConfig } from "@webmcp-agents/server";

// Every span the app created carries webmcp.custom: true. The
// server exports the library's spans and drops the app's own.
export const telemetry: ObservabilityConfig = {
  spanFilter: (span) => span.attributes[ATTR_CUSTOM] !== true,
};
