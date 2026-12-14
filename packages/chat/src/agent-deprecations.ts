/**
 * The earlier forms of an agent definition (D20, R-AGENT-2), named once in development where the agent is used: the
 * agent server at start-up, and the browser's session and runs. Not in `defineWebAgent`: `agent.ts` imports nothing at
 * runtime, so `/agent` stays plain data for `vite.config.ts` and the server.
 */
import { flattenWebAgents, isProviderModelId, type WebAgent } from "./agent";
import { warnDeprecated } from "./dev";

/** Warns for a `tools` function or a provider id as `model` anywhere in these agents' trees. */
export function warnEarlierAgentForms(agents: Iterable<WebAgent>): void {
  for (const agent of agents) {
    for (const def of flattenWebAgents([agent]).values()) {
      if (typeof def.tools === "function") {
        warnDeprecated({
          api: "defineWebAgent({ tools: function })",
          use: 'list the tools instead (tools: [tools.getCart, "add_to_cart"]), so the server can read the list',
          anchor: "agent-tools",
        });
      }
      if (typeof def.model === "string" && isProviderModelId(def.model)) {
        warnDeprecated({
          api: 'defineWebAgent({ model: "<provider>/<model>" })',
          use: 'name one of the server\'s models (model: "fast", from createWebMCPAgentServer({ models }))',
          anchor: "agent-model",
        });
      }
    }
  }
}
