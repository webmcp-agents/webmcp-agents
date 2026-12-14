/**
 * The agent server's routes, by method and last path segment, wherever it is mounted (`/api/agents`, `/assistant/v2`,
 * an optional catch-all): `GET` at the base path is the manifest, `POST <base>/<feature>` a feature. The base path is
 * the request's path minus a feature segment, so it needs no option to keep in step with the file's location. A mount
 * path that itself ends in a feature name (`/api/chat`) is not supported.
 */

/** The features a page posts to, by the last segment of the path. */
export const AGENT_SERVER_FEATURES = ["chat", "transcribe", "speech", "realtime", "telemetry"] as const;

/** One feature route: `POST <base>/<feature>`. */
export type AgentServerFeature = (typeof AGENT_SERVER_FEATURES)[number];

/** Where a request goes. */
export type Route =
  | { kind: "manifest"; base: string }
  | { kind: "feature"; feature: AgentServerFeature; base: string }
  | { kind: "options"; base: string }
  /** No route takes this method here: `allow` lists the ones that do. */
  | { kind: "method"; allow: string }
  | { kind: "missing" };

const isFeature = (segment: string): segment is AgentServerFeature => (AGENT_SERVER_FEATURES as readonly string[]).includes(segment);

/** The path without trailing slashes (`/api/agents/` → `/api/agents`), `/` for the root. */
const trimmed = (path: string): string => path.replace(/\/+$/, "") || "/";

/** The base path of a request: its path minus a feature segment. */
export function basePathOf(req: Request): string {
  const path = trimmed(new URL(req.url).pathname);
  const at = path.lastIndexOf("/");
  const last = path.slice(at + 1);
  return isFeature(last) ? path.slice(0, at) || "/" : path;
}

/**
 * The route of a request: `OPTIONS` anywhere is a preflight; `GET` on a non-feature path the manifest; `POST` on a
 * feature path that feature; a `GET` to a feature or any other method `method` (405); a `POST` elsewhere `missing`
 * (404).
 */
export function routeOf(req: Request): Route {
  const path = trimmed(new URL(req.url).pathname);
  const last = path.slice(path.lastIndexOf("/") + 1);
  const base = basePathOf(req);
  if (req.method === "OPTIONS") return { kind: "options", base };
  if (isFeature(last)) {
    if (req.method === "POST") return { kind: "feature", feature: last, base };
    return { kind: "method", allow: "POST, OPTIONS" };
  }
  if (req.method === "GET") return { kind: "manifest", base };
  if (req.method === "POST") return { kind: "missing" };
  return { kind: "method", allow: "GET, OPTIONS" };
}
