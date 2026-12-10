// A stand-in for
// @elevenlabs/client
// so the voice snippets type-check without installing it (the framework
// tsconfigs and knip.json map the name here). Only what
// @webmcp-agents/voice/elevenlabs calls. Read from the package's
// published 1.40 types and its docs
// (https://elevenlabs.io/docs/eleven-agents/libraries/java-script)
// on 2026-12-10.
export interface VoiceConversation {
  endSession(): Promise<void>;
  setMicMuted(isMuted: boolean): void;
  getInputVolume(): number;
  sendContextualUpdate(text: string): void;
}

export declare const Conversation: {
  startSession(options: {
    conversationToken?: string;
    agentId?: string;
    connectionType?: "webrtc" | "websocket";
    inputDeviceId?: string;
    clientTools?: Record<
      string,
      (
        parameters: unknown,
      ) => Promise<string | number | void> | string | number | void
    >;
    onConnect?: (props: { conversationId: string }) => void;
    onDisconnect?: (details: {
      reason: "user" | "agent" | "error";
      message?: string;
    }) => void;
    onError?: (message: string, context?: unknown) => void;
    onMessage?: (props: {
      message: string;
      role: "user" | "agent";
      event_id: number;
    }) => void;
    onModeChange?: (props: { mode: "speaking" | "listening" }) => void;
    onInterruption?: (props: { event_id: number }) => void;
  }): Promise<VoiceConversation>;
};
