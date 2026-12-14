import { AgentChat } from "@webmcp-agents/client/chat";

// Another shortcut, or none: `shortcut: false` keeps the button only.
export function Chat() {
  return <AgentChat textSelection={{ shortcut: "Ctrl+Shift+K" }} />;
}
