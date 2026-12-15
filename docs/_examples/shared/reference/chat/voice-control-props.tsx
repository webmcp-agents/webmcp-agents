import {
  type AgentChatState,
  type VoiceModeControls,
  voiceControlProps,
} from "@webmcp-agents/client/chat";

import { Button } from "@/components/ui/button";

// A control of your own, worded by the chat's catalog.
export function MyVoiceButton({
  chat,
  voice,
}: {
  chat: AgentChatState;
  voice: VoiceModeControls;
}) {
  const props = voiceControlProps(voice, { t: chat.t });

  return (
    <div className="flex items-center gap-2">
      <Button aria-label={props.label} onClick={props.toggle}>
        {/* the level, 0–1, as --wa-chat-mic-level */}
        <span ref={voice.meterRef} className="size-3 rounded-full" />
      </Button>
      {props.stateLabel && <span>{props.stateLabel}</span>}
      {props.state !== "idle" && (
        <Button
          variant="outline"
          aria-label={props.muteLabel}
          aria-pressed={props.muted}
          onClick={props.toggleMute}
        >
          Mute
        </Button>
      )}
      <p aria-live="polite" className="sr-only">
        {props.announcement}
      </p>
    </div>
  );
}
