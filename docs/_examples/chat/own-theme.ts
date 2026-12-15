import {
  defineChatTheme,
  extendChatTheme,
} from "@webmcp-agents/client/chat";

// A theme of your own, with the keys a preset sets: colors and
// their states, shape, spacing, sizes, type. Pass it as `theme`.
export const house = defineChatTheme({
  light: {
    color: {
      bg: "#ffffff",
      fg: "#1a1a1a",
      muted: "#5c5c5c",
      accent: "#7a1f5c",
      accentInk: "#ffffff",
      primaryHover: "#64194b",
      primaryPressed: "#4d133a",
      focusRing: "#1a1a1a",
    },
    radius: { control: "6px", panel: "12px" },
    size: { controlMd: "36px", focusRing: "2px" },
    font: { family: "Inter, system-ui, sans-serif" },
  },
  dark: {
    color: {
      bg: "#141414",
      fg: "#f2f2f2",
      muted: "#b3b3b3",
      accent: "#e58fc7",
      accentInk: "#141414",
      primaryHover: "#eba6d3",
      primaryPressed: "#f0bddf",
      focusRing: "#f2f2f2",
    },
    radius: { control: "6px", panel: "12px" },
    size: { controlMd: "36px", focusRing: "2px" },
    font: { family: "Inter, system-ui, sans-serif" },
  },
});

// A product's variant of it: one key changed in both schemes.
export const compact = extendChatTheme(house, {
  size: { controlMd: "32px" },
});
