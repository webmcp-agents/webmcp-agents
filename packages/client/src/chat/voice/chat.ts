/** What the voice hooks read from the chat (`useAgentChat()`): its language, and the agent server it talks to. */
import type { AgentChat } from "../session/use-agent-chat";

/** The part of `useAgentChat()`'s value the voice hooks read. A whole `useAgentChat()` value fits. */
export type VoiceChat = Pick<AgentChat, "t" | "server">;
