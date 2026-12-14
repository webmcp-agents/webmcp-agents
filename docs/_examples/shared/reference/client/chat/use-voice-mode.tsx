import {
  useAgentChat,
  useVoiceMode,
  VoiceControl,
} from "@webmcp-agents/client/chat";

import { shopper } from "@/agents";

// Under <WebAgentsProvider>: voice mode runs on the agent
// server's realtime voice when its manifest enables it.
export function MyVoiceBar() {
  const chat = useAgentChat({ agent: shopper });
  const voice = useVoiceMode({ chat });

  if (!voice.available) return null;
  return (
    <div data-web-agents-ui="chat">
      {/* Start, the state, mute and End; then the download
          card, when a press offers one. */}
      <VoiceControl voice={voice} />
    </div>
  );
}
