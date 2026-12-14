/**
 * The phase 1 bridge to the agent server (`createWebMCPAgentServer`), as `createCloudAdapter` has one for chat: the
 * server's voice routes (`…/transcribe`, `…/speech`, `…/realtime`) take no GET, and what a voice engine read from
 * that GET is in the manifest at the parent path. The manifest's GET also starts the session every POST needs.
 */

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
