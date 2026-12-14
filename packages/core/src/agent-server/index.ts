/**
 * @webmcp-agents/core/agent-server: the browser's side of `createWebMCPAgentServer`: the manifest, the session and
 * its challenge, the routes' URLs from one base path, and the page's current server for code outside React. Its own
 * entry, so the cursor's bundle carries none of it.
 */
export {
  type AgentServerChallenge,
  type AgentServerClient,
  type AgentServerClientOptions,
  type AgentServerState,
  createAgentServerClient,
  currentAgentServer,
  DEFAULT_AGENT_ENDPOINT,
  defaultAgentServer,
  provideAgentServer,
} from "./client";
export { type AgentServerFeature, type AgentServerManifest, CHALLENGE_HEADER } from "./manifest";
export { type Deprecation, DEPRECATIONS_ON, deprecationText, MIGRATION_DOCS, resetDeprecations, warnDeprecated } from "./deprecation";
