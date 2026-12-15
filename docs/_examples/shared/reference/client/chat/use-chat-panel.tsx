import { AgentChat, useChatPanel } from "@webmcp-agents/client/chat";
import { Button } from "@/components/ui/button";

import { shopper } from "@/agents";

// Anywhere on the page: the header, a menu, a help link.
export function AskButton() {
  const chat = useChatPanel();
  return (
    <Button
      variant="outline"
      onClick={chat.toggle}
      aria-expanded={chat.open}
      disabled={!chat.mounted}
    >
      Ask the assistant
    </Button>
  );
}

// The chat itself, without its own button in the corner.
export function Chat() {
  return <AgentChat agent={shopper} launcher={false} />;
}
