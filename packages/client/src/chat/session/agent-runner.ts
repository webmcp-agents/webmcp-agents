/**
 * Hands `agent.invoke` (`@webmcp-agents/core/agent`) the browser loop. Core cannot import the client, so the client
 * leaves a loader under a `globalThis` key when any of its entries loads; the loop itself loads on the first call.
 */
const AGENT_RUNNER = Symbol.for("@webmcp-agents/agent-runner");

(globalThis as { [AGENT_RUNNER]?: () => Promise<unknown> })[AGENT_RUNNER] ??= () => import("./run-agent");
