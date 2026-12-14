import {
  MicButton,
  useAgentChat,
  useDictation,
} from "@webmcp-agents/client/chat";
import { useRef, useState } from "react";

import { shopper } from "@/agents";
import { Button } from "@/components/ui/button";

// Under <WebAgentsProvider>: the agent server's manifest says
// whether it transcribes. No transcriber is passed here.
export function MyComposer() {
  const chat = useAgentChat({ agent: shopper });
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({
    chat,
    value: text,
    setValue: setText,
    inputRef,
  });

  return (
    <div data-web-agents-ui="chat" className="flex gap-2">
      <textarea
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {/* Its download card follows it when a press offers one. */}
      {dictation.available && <MicButton dictation={dictation} />}
      <Button
        onClick={() => {
          chat.sendMessage({ text });
          setText("");
        }}
      >
        Send
      </Button>
    </div>
  );
}
