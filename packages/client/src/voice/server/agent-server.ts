/**
 * The voice routes of the page's agent server (`createWebMCPAgentServer`): `…/transcribe`, `…/speech`, `…/realtime`
 * under the provider's `endpoint` (R-MAN-4). What a route offers is in the server's manifest, which also starts the
 * session every POST needs.
 */

import { type AgentServerClient, createAgentServerClient, currentAgentServer, defaultAgentServer } from "@webmcp-agents/core/agent-server";

/** The manifest's key for each voice route. */
const FEATURES = { transcribe: "transcription", speech: "speech", realtime: "realtime" } as const;

/** A voice route, by its last segment. */
type VoiceFeature = keyof typeof FEATURES;

/** One voice route of the page: its info and its requests, through the agent server's session. */
export interface VoiceRoute {
  /** What the manifest says of the route (its feature entry: `{ enabled, … }`), as JSON. */
  info(init: RequestInit): Promise<Response>;
  /** A request to the route, through the server's session (a `401` reads the manifest again and retries once). */
  send(init: RequestInit): Promise<Response>;
  /** The route's URL now (for a client that posts by itself, the AI SDK's realtime session). */
  url(): Promise<string>;
}

/**
 * The route `feature` of the page's agent server: the provider's, else one at the default path. An engine given its
 * own `fetch` (a test, a custom transport) talks to the default path through it when there is no provider.
 */
export function voiceRoute(feature: VoiceFeature, fetcher?: typeof fetch): VoiceRoute {
  let own: AgentServerClient | undefined;
  const server = (): AgentServerClient => {
    const provided = currentAgentServer();
    if (provided) return provided;
    if (!fetcher) return defaultAgentServer();
    own ??= createAgentServerClient({ fetch: fetcher });
    return own;
  };
  return {
    async info() {
      const target = server();
      await target.load();
      const manifest = target.manifest();
      if (!manifest) return Response.json({ error: "unavailable" }, { status: 503 });
      const part = (manifest[FEATURES[feature]] ?? {}) as { enabled?: boolean };
      return Response.json({ ...part, enabled: part.enabled === true });
    },
    send: (init) => server().fetch(feature, init),
    async url() {
      return server().url(feature);
    },
  };
}
