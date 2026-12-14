import { extendChatTheme } from "@webmcp-agents/client/chat";

import { theme } from "./theme";

// Your brand theme, with its own hover and pressed colors
// and a 2px underline under the focused message box.
export const branded = extendChatTheme(theme, {
  color: {
    primaryHover: "#0043ce",
    primaryPressed: "#002d9c",
    inputUnderline: "#0f62fe",
  },
  size: { inputUnderline: "2px" },
});

// Dark only: a darker panel, light stays as it was.
export const night = extendChatTheme(branded, {
  dark: { color: { bg: "#000000" } },
});
