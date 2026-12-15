/**
 * The agent server's telemetry: the layer `createWebMCPAgentServer({ telemetry })` builds from its configuration, and
 * the relay it serves at `POST <base>/telemetry`. Internal: the package root exports only the option's types
 * (`ObservabilityConfig`, `OtlpTarget`…); `defineObservability` and `otlp` are Hidden (R-PKG-18). Tests import them here.
 *
 * Everything here is experimental in 0.5.0.
 */
export { resolveTarget } from "./config";
export { defineObservability, otlp } from "./observability";
export { RELAY_MAX_BYTES } from "./relay";
export type { CustomSpanOptions, Observability, ObservabilityConfig, TelemetryRelayOptions, VoiceRequestInfo } from "./types";
export type {
  Attributes,
  AttributeValue,
  CustomAttributes,
  OtlpTarget,
  ReadableSpanLike,
  Sampling,
  SamplingContext,
  SpanExporter,
  SpanProcessor,
  TracerProvider,
  TracerProviderOption,
} from "@webmcp-agents/core/internal";
