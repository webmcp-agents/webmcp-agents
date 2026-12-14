import { useAgentChat } from "@webmcp-agents/client/chat";

import { shopper } from "@/agents";
import { Button } from "@/components/ui/button";

// Under <WebAgentsProvider>, so the agent's tools are on the page.
export function MyChat() {
  const chat = useAgentChat({ agent: shopper });

  return (
    // data-web-agents-ui: library UI, where Confirm and Decline count
    <div data-web-agents-ui="chat" className="flex flex-col gap-3">
      {chat.messages.map((message) => (
        <div key={message.id}>
          <p>
            {message.parts
              .map((part) => (part.type === "text" ? part.text : ""))
              .join("")}
          </p>
          {message.parts.map((part) => {
            if (part.type !== "dynamic-tool") return null;

            const phase = chat.toolPhase(part);
            return (
              <div key={part.toolCallId}>
                <p>
                  {phase?.phase === "parked"
                    ? phase.prompt
                    : `${part.toolName}: ${phase?.phase}`}
                </p>
                {/* No onClick: the person's click confirms. */}
                {phase?.confirmProps && (
                  <Button {...phase.confirmProps}>Confirm</Button>
                )}
                {phase?.declineProps && (
                  <Button variant="outline" {...phase.declineProps}>
                    Decline
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {chat.suggestions.map((text) => (
        <Button
          key={text}
          variant="outline"
          onClick={() => chat.sendMessage({ text })}
        >
          {text}
        </Button>
      ))}

      {chat.status === "streaming" && (
        <Button onClick={chat.stop}>Stop</Button>
      )}
      {chat.status === "error" && (
        <Button onClick={chat.regenerate}>Try again</Button>
      )}
    </div>
  );
}
