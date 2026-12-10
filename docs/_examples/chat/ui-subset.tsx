import { AgentChat } from "@webmcp-agents/chat";
import { askChoice, showCard } from "@webmcp-agents/chat/ui";

// Only these two are offered to the model: list what the
// assistant needs, so it has fewer tools to choose from.
export function Chat() {
  return <AgentChat ui={[askChoice, showCard]} />;
}
