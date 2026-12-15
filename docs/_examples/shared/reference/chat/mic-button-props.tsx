import {
  type AgentChatState,
  type DictationControls,
  micButtonProps,
} from "@webmcp-agents/client/chat";
import { MicIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

// A button of your own, worded by the chat's catalog: the
// language and the model's name come from the controls.
export function MyMicButton({
  chat,
  dictation,
}: {
  chat: AgentChatState;
  dictation: DictationControls;
}) {
  const props = micButtonProps(dictation, { t: chat.t });

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={props.label}
        aria-pressed={props.state === "listening"}
        aria-disabled={props.unavailable || undefined}
        title={props.hint}
        onClick={props.toggle}
      >
        {/* --wa-chat-mic-level (0–1) is set here while it
            listens */}
        <span ref={dictation.meterRef}>
          <MicIcon />
        </span>
      </Button>
      {props.message && <p role="alert">{props.message}</p>}
      <p aria-live="polite" className="sr-only">
        {props.announcement}
      </p>
    </>
  );
}
