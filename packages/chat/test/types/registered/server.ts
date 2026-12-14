/** The app's server file, as `api/agents/[...path].ts` would be: its type is all the page imports. */
import { createWebMCPAgentServer } from "../../../src/server/agent-server";

export default createWebMCPAgentServer({
  models: {
    fast: { provider: "openai", model: "gpt-5.5" },
    smart: { provider: "anthropic", model: "claude-sonnet-5-5" },
  },
  env: {},
  session: false,
});
