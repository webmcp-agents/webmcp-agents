import { AgentChat } from "@webmcp-agents/client/chat";

import { shopper } from "@/agents";

// The person selects text on the page, presses "Quote in chat"
// (or Alt+Shift+Q), and asks about it. Off unless you turn it on.
export function Chat() {
  return <AgentChat agent={shopper} textSelection />;
}
