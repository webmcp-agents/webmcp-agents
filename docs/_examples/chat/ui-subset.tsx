import { AgentChat } from "@webmcp-agents/client/chat";
import { askChoice, showCard } from "@webmcp-agents/client/ui";

// Only these two are offered to the model: list what the
// assistant needs, so it has fewer tools to choose from.
export function Chat() {
  return <AgentChat ui={[askChoice, showCard]} />;
}
