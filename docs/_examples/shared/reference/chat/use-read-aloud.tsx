import {
  canReadAloud,
  ReadAloud,
  useAgentChat,
  useReadAloud,
} from "@webmcp-agents/chat";

import { shopper } from "@/agents";

// Under <WebAgentsProvider>: the agent server's manifest says
// whether it speaks. No speaker is passed here.
export function MyThread() {
  const chat = useAgentChat({ agent: shopper });
  const read = useReadAloud({ chat });

  return (
    <div data-web-agents-ui="chat">
      {chat.session.messages.map((message) => (
        <div key={message.id}>
          <p>
            {message.parts
              .map((part) => (part.type === "text" ? part.text : ""))
              .join("")}
          </p>
          {/* The voice's download card shows under the reply
              whose press offered it. */}
          {read.available && canReadAloud(message) && (
            <ReadAloud read={read} message={message} />
          )}
        </div>
      ))}
    </div>
  );
}
