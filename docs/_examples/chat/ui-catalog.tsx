import { AgentChat } from "@webmcp-agents/client/chat";
import { catalog } from "@webmcp-agents/client/ui";

// Every built-in component: the agent can ask a question and
// show cards, lists, tables and notices in the thread.
export function Chat() {
  return <AgentChat ui={catalog} />;
}
