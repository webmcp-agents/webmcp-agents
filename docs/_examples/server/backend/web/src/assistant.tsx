import { AgentChat } from "@webmcp-agents/client/chat";
import { WebAgentsProvider } from "@webmcp-agents/client/react";

import { shopper } from "../../packages/agents";

// Nothing here knows the backend: the provider reads the agent
// server's manifest at /api/agents, and the chat posts beside it.
export function Assistant() {
  return (
    <WebAgentsProvider>
      <AgentChat agent={shopper} />
    </WebAgentsProvider>
  );
}
