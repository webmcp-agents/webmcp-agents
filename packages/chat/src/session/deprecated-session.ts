/**
 * `useAgentSession` as the package exported it (R-CUSTOM-6, C3): still working, warning once in development. The
 * chat's own code (`useAgentChat`) calls the original in `./use-agent-session`, which never warns.
 */
import { warnDeprecated } from "../dev";
import type { AgentAdapter } from "../types";
import { type AgentSession, useAgentSession as session, type UseAgentSessionOptions } from "./use-agent-session";

/**
 * A conversation with `adapter` about this page.
 *
 * @deprecated Use `useAgentChat()`: the same session, with the model, voice and quotes wired to the provider's server.
 */
export function useAgentSession(adapter: AgentAdapter, options?: UseAgentSessionOptions): AgentSession {
  warnDeprecated({ api: "useAgentSession", use: "use useAgentChat(), which runs the same session", anchor: "use-agent-session" });
  return session(adapter, options);
}
