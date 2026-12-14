"use client";

import { ObserveAgents } from "@webmcp-agents/client/telemetry";

import { consent } from "@/lib/consent";

// Render it once, inside <WebAgentsProvider>. Each run the person
// agreed to becomes spans, posted to the agent server's relay
// (<endpoint>/telemetry).
export function ObserveRuns() {
  return <ObserveAgents enabled={() => consent.analytics} />;
}
