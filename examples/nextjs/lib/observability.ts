/**
 * The server's telemetry: the agent server exports each model step and relays the page's spans with it. Where spans
 * go is the standard OTEL_* environment (see docs/observability); with none set it stays off, and the app behaves as
 * it did without it.
 */
import type { AgentServerTelemetry } from "@webmcp-agents/server";

export const observability: AgentServerTelemetry = { serviceName: "field-store-nextjs" };
