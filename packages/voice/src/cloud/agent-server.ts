/**
 * The phase 1 bridge to the agent server (`createWebMCPAgentServer`), as `createCloudAdapter` has one for chat: the
 * server's voice routes (`…/transcribe`, `…/speech`, `…/realtime`) take no GET, and what a voice engine read from
 * that GET is in the manifest at the parent path. The manifest's GET also starts the session every POST needs.
 */

import { type AgentServerClient, currentAgentServer } from "@webmcp-agents/core/agent-server";
import { warnDeprecated } from "@webmcp-agents/chat";

/** The manifest's key for each voice route. */
const FEATURES = { transcribe: "transcription", speech: "speech", realtime: "realtime" } as const;

/** The manifest URL for an agent server's voice route (`/api/agents/speech` → `/api/agents`), else undefined. */
function manifestUrlOf(endpoint: string): { url: string; key: (typeof FEATURES)[keyof typeof FEATURES] } | undefined {
  const [path = ""] = endpoint.split(/[?#]/);
  const match = /\/(transcribe|speech|realtime)\/?$/.exec(path);
  if (!match) return undefined;
  return { url: path.slice(0, match.index) || "/", key: FEATURES[match[1] as keyof typeof FEATURES] };
}

/**
 * The endpoint's GET; when it answers 405 on an agent server's voice route, the manifest's GET instead, answered as
 * the old route did (`{ enabled, maxDurationMs }`).
 */
export async function getEndpointInfo(
  fetcher: (input: string, init: RequestInit) => Promise<Response>,
  endpoint: string,
  init: RequestInit,
): Promise<Response> {
  const res = await fetcher(endpoint, { ...init, method: "GET" });
  const manifest = res.status === 405 ? manifestUrlOf(endpoint) : undefined;
  if (!manifest) return res;
  const parent = await fetcher(manifest.url, { ...init, method: "GET" });
  if (!parent.ok) return parent;
  const body = (await parent.json().catch(() => null)) as Record<string, { enabled?: boolean; maxDurationMs?: number } | undefined> | null;
  const feature = body?.[manifest.key];
  return Response.json({ enabled: feature?.enabled === true, ...(feature?.maxDurationMs && { maxDurationMs: feature.maxDurationMs }) });
}

// ---------- phase 2: the provider's agent server, its URLs derived from the provider's `endpoint` (R-MAN-4) ----------

/** The manifest's key for each voice route, by route. */
type VoiceFeature = keyof typeof FEATURES;

/**
 * The provider's agent server for an engine that was given no URL of its own, once its manifest is read; undefined
 * without a provider, with an engine URL, or when nothing answers at the provider's default path (an app whose voice
 * routes are still the older handlers keeps them).
 */
async function serverFor(explicit: string | undefined): Promise<AgentServerClient | undefined> {
  if (explicit !== undefined) return undefined;
  const server = currentAgentServer();
  if (!server) return undefined;
  const state = await server.load();
  return state.status === "error" && state.reason === "missing" && !server.explicit ? undefined : server;
}

/** One voice route of the page: its info and its requests, through the provider's server or the engine's own URL. */
export interface VoiceRoute {
  /** What the route's GET answered (`{ enabled, maxDurationMs }`), from the manifest when the provider's server serves it. */
  info(init: RequestInit): Promise<Response>;
  /** A request to the route: through the server's session (a `401` reads the manifest again and retries once). */
  send(init: RequestInit): Promise<Response>;
  /** The route's URL now (for a client that posts by itself, the AI SDK's realtime session). */
  url(): Promise<string>;
}

/**
 * The route `feature` of the provider's agent server, or `explicit` (the engine's deprecated `endpoint`, which wins and
 * warns), or `legacy` (the older handler's path) when the page has no agent server.
 */
export function voiceRoute(
  feature: VoiceFeature,
  explicit: string | undefined,
  legacy: string,
  fetcher: (input: string, init: RequestInit) => Promise<Response>,
  api: string,
): VoiceRoute {
  if (explicit !== undefined) {
    warnDeprecated({
      api: `${api}({ endpoint })`,
      use: "set the provider's `endpoint` once (<WebAgentsProvider endpoint>): every engine derives its URL from it",
      anchor: "engine-endpoint",
    });
  }
  const own = explicit ?? legacy;
  return {
    async info(init) {
      const server = await serverFor(explicit);
      if (!server) return getEndpointInfo(fetcher, own, init);
      const manifest = server.manifest();
      if (!manifest) return Response.json({ error: "unavailable" }, { status: 503 });
      const part = manifest[FEATURES[feature]] as { enabled?: boolean; maxDurationMs?: number };
      return Response.json({ enabled: part.enabled === true, ...(part.maxDurationMs && { maxDurationMs: part.maxDurationMs }) });
    },
    async send(init) {
      const server = await serverFor(explicit);
      return server ? server.fetch(feature, init) : fetcher(own, init);
    },
    async url() {
      return (await serverFor(explicit))?.url(feature) ?? own;
    },
  };
}
