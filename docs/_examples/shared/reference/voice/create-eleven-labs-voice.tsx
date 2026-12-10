import { AgentChat } from "@webmcp-agents/chat";
import { createElevenLabsVoice } from "@webmcp-agents/voice/elevenlabs";

import { shopper } from "@/agents";

// Once per page, outside any component. @elevenlabs/client loads
// only when the person starts voice mode; /api/elevenlabs answers
// the conversation token, so the API key stays on the server.
const voice = createElevenLabsVoice({
  agentId: "agent_01jexample",
  endpoint: "/api/elevenlabs",
});

export function Chat() {
  return <AgentChat agent={shopper} voice={voice} />;
}
