/**
 * The one development warning for an API a newer one replaced (phase 2 of the API restructure): named once per page,
 * with what to use instead and the migration page's anchor. Packages pass `dev` from their own literal
 * `process.env.NODE_ENV === "development"` check (a bundler replaces it in the app; a library built for the browser
 * would bake it in), so a production build and a test run (NODE_ENV "test") print nothing.
 */

/** The migration page every warning links to, with the API's anchor. */
export const MIGRATION_DOCS = "/docs/more/migration";

/** On `globalThis`: the APIs already named on this page, shared by every copy of the packages. */
const WARNED = Symbol.for("web-agents.deprecations");
/** On `globalThis`: `true` turns the warnings on outside development (a test that asserts one). */
export const DEPRECATIONS_ON = Symbol.for("web-agents.deprecations.on");

type Slot = { [WARNED]?: Set<string>; [DEPRECATIONS_ON]?: boolean };

/** One replaced API. */
export interface Deprecation {
  /** The API as the app wrote it: `"useOptionalWebAgents"`, `"<AgentChat adapter>"`. */
  api: string;
  /** What to write instead, as a sentence fragment: `"use useWebAgents({ optional: true })"`. */
  use: string;
  /** The anchor on the migration page: `"use-optional-web-agents"`. */
  anchor: string;
}

/** The warning's text. */
export const deprecationText = ({ api, use, anchor }: Deprecation): string =>
  `[webmcp-agents] ${api} is deprecated: ${use}. See ${MIGRATION_DOCS}#${anchor}`;

/** Warns once per page that `api` is replaced, in development only (or when a test turned them on). */
export function warnDeprecated(dev: boolean, deprecation: Deprecation): void {
  const g = globalThis as Slot;
  if (!dev && g[DEPRECATIONS_ON] !== true) return;
  g[WARNED] ??= new Set();
  const seen = g[WARNED];
  if (seen.has(deprecation.api)) return;
  seen.add(deprecation.api);
  console.warn(deprecationText(deprecation));
}

/** Forgets which APIs were named (a test that asserts the same warning twice). */
export function resetDeprecations(): void {
  (globalThis as Slot)[WARNED]?.clear();
}
