import {
  QuoteButton,
  QuoteChips,
  useAgentChat,
  useTextSelection,
} from "@webmcp-agents/client/chat";
import { type QuotePart } from "@webmcp-agents/client";
import { useRef, useState } from "react";

import { shopper } from "@/agents";
import { Button } from "@/components/ui/button";

// Under <WebAgentsProvider>, with the chat open.
export function MyQuotingChat() {
  const chat = useAgentChat({ agent: shopper });
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // With `chat`, quoting is on: no `textSelection` needed.
  const quoting = useTextSelection({ chat, inputRef });

  function send() {
    chat.sendMessage({ text, quotes: quoting.inputs });
    quoting.clear();
    setText("");
  }

  return (
    <div data-web-agents-ui="chat" className="flex flex-col gap-2">
      {chat.session.messages.map((message) => (
        <QuoteChips
          key={message.id}
          quotes={message.parts.filter(
            (part): part is QuotePart => part.type === "quote",
          )}
          sent
        />
      ))}

      <QuoteChips quoting={quoting} />
      <textarea
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => quoting.onComposerKeyDown(e)}
      />
      <Button onClick={send}>Send</Button>
      <QuoteButton quoting={quoting} />
    </div>
  );
}
