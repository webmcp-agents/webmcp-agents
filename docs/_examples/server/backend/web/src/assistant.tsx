import { AgentChat, createCloudAdapter } from "@webmcp-agents/chat";

import { shopper } from "../../packages/agents";

// Nothing here knows the backend: the chat posts to the agent
// server's chat route and reads its manifest beside it.
const cloud = createCloudAdapter({ api: "/api/agents/chat" });

export function Assistant() {
  return <AgentChat adapter={cloud} agent={shopper} />;
}
