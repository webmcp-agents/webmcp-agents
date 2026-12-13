import { extendChatTheme } from "@webmcp-agents/chat";
import { dga } from "@webmcp-agents/chat/themes/dga";

// DGA with a rounder panel, in light and dark.
export const theme = extendChatTheme(dga(), {
  radius: { panel: "24px" },
});

// Dark only: a black panel; light stays DGA's.
export const night = extendChatTheme(theme, {
  dark: { color: { bg: "#000000" } },
});
