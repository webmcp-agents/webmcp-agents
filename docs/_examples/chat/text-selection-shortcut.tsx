import { AgentChat } from "@webmcp-agents/chat";

// Another shortcut, or none: `shortcut: false` keeps the button only.
export function Chat() {
  return <AgentChat textSelection={{ shortcut: "Ctrl+Shift+K" }} />;
}
