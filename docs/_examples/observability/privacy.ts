import type { ObservabilityConfig } from "@webmcp-agents/server";

export const telemetry: ObservabilityConfig = {
  // Off by default. On, every value is still redacted, last.
  recordInputs: true,
  recordOutputs: false,

  // Your rules, merged over the defaults for telemetry only.
  redact: { keys: (defaults) => [...defaults, "loyaltyId"] },
};
