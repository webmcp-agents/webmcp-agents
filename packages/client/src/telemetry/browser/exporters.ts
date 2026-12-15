/**
 * The browser's built-in exporters: a POST of OTLP JSON to the app's relay (the default) or to a collector, and the
 * console. No dependency: `fetch` and `JSON` only.
 */
import { currentAgentServer } from "@webmcp-agents/core/agent-server";
import { SCOPE_NAME } from "@webmcp-agents/core/internal";
import type { Attributes } from "@webmcp-agents/core/internal";
import { keyValues, VERSION } from "@webmcp-agents/core/internal";
import type { BrowserSpanExporter, SpanRecord } from "./types";

/** The relay's default path: `observability.relay()` mounted at `/api/telemetry`. */
export const DEFAULT_RELAY = "/api/telemetry";

/** Milliseconds since the epoch as OTLP's nanosecond string. */
const ns = (ms: number): string => String(Math.round(ms * 1e6));

/** An OTLP JSON `ExportTraceServiceRequest` for these spans, under one resource and this package's scope. */
export const otlpBody = (resource: Attributes, spans: readonly SpanRecord[]) => ({
  resourceSpans: [
    {
      resource: { attributes: keyValues(resource) },
      scopeSpans: [
        {
          scope: { name: SCOPE_NAME, version: VERSION },
          spans: spans.map((s) => ({
            traceId: s.traceId,
            spanId: s.spanId,
            ...(s.parentSpanId && { parentSpanId: s.parentSpanId }),
            name: s.name,
            kind: 1,
            startTimeUnixNano: ns(s.startTime),
            endTimeUnixNano: ns(s.endTime),
            attributes: keyValues(s.attributes),
            events: s.events.map((e) => ({ name: e.name, timeUnixNano: ns(e.time), attributes: keyValues(e.attributes) })),
            status: {
              code: s.status.code === "error" ? 2 : s.status.code === "ok" ? 1 : 0,
              ...(s.status.message && { message: s.status.message }),
            },
          })),
        },
      ],
    },
  ],
});

/**
 * POSTs each batch as OTLP JSON. `keepalive` lets a batch sent while the page unloads arrive. A `404` / `405` means
 * there is no relay at that URL: nothing more is sent. Failures are swallowed: telemetry never breaks the page.
 */
export function postExporter(
  url: string,
  resource: Attributes,
  headers: Record<string, string> = {},
  send: (url: string, init: RequestInit) => Promise<Response> = (u, init) => fetch(u, init),
): BrowserSpanExporter {
  let gone = false;
  return {
    export(spans) {
      if (gone || !spans.length) return;
      const body = JSON.stringify(otlpBody(resource, spans));
      return send(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body,
        // the browser caps keepalive bodies at 64 KB (bytes, not UTF-16 code units: non-ASCII text counts more)
        keepalive: new TextEncoder().encode(body).byteLength < 60_000,
        credentials: "same-origin",
      }).then(
        (res) => {
          if (res.status === 404 || res.status === 405) gone = true;
        },
        () => {},
      );
    },
  };
}

/**
 * The default destination: the provider's agent server's `/telemetry` route, derived from its `endpoint` (R-EXP-8),
 * when its manifest says telemetry is on (off: nothing is sent); without an agent server, the older relay path.
 * Decided at the first batch (the provider has read the manifest by then) and kept.
 */
export function relayExporter(resource: Attributes): BrowserSpanExporter {
  let target: Promise<BrowserSpanExporter | undefined> | undefined;
  const resolve = async (): Promise<BrowserSpanExporter | undefined> => {
    const server = currentAgentServer();
    const state = await server?.load();
    if (!server || !state || (state.status === "error" && state.reason === "missing" && !server.explicit)) {
      return postExporter(DEFAULT_RELAY, resource);
    }
    if (state.status !== "ready" || !state.manifest.telemetry.enabled) return undefined;
    return postExporter(server.url("telemetry"), resource, {}, (_url, init) => server.fetch("telemetry", init));
  };
  return {
    export(spans) {
      if (!spans.length) return;
      target ??= resolve().catch(() => undefined);
      return target.then((exporter) => exporter?.export(spans));
    },
  };
}

/** One error per problem, so a bad option logs once however many runs it affects. */
const said = new Set<string>();
export const warnOnce = (message: string): void => {
  if (said.has(message)) return;
  said.add(message);
  console.error(`[web-agents/telemetry] ${message}`);
};
