import { AgentChat } from "@webmcp-agents/client/chat";
import { createLocalLLM } from "@webmcp-agents/client/local";

import { shopper } from "@/agents";

// Once per page, at module scope: it holds the on-device model,
// downloaded only after the person's click.
const local = createLocalLLM();

// "smart" and "fast" are the agent server's `models`; the switcher
// offers both, then the on-device model.
export function Assistant() {
  return (
    <AgentChat agent={shopper} model={["smart", "fast"]} llm={local} />
  );
}
