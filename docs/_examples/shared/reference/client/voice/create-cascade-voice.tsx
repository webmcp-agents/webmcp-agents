import { AgentChat } from "@webmcp-agents/client/chat";
import { createCascadeVoice } from "@webmcp-agents/client/voice";
import {
  createLocalSpeaker,
  createLocalTranscriber,
} from "@webmcp-agents/client/voice/local";

import { shopper } from "@/agents";

// Once per page, outside any component: the pieces hold
// their models. Nothing downloads until the person agrees.
const voice = createCascadeVoice({
  transcriber: createLocalTranscriber(),
  speaker: createLocalSpeaker(),
});

export function Chat() {
  return <AgentChat agent={shopper} voice={voice} />;
}
