/**
 * The DGA preset (`@webmcp-agents/chat/themes/dga`): the chat in the identity of the Saudi Digital Government
 * Authority's "Platforms Code" design system, light and dark.
 *
 * Placeholder of the foundation: the entry, its export and its types are declared so the build, the docs and the
 * other areas can rely on them; the values (design D13) are filled in by the preset's own task group.
 */
import type { ChatTheme } from "../customize/types";

/** Options of {@link dga}. */
export interface DgaThemeOptions {
  /**
   * Set `font.family` to DGA's IBM Plex Sans Arabic stack. The app loads the font itself; `false` leaves every font
   * key out, so the chat keeps the page's or the default font. Default `true`.
   */
  font?: boolean;
}

/**
 * The DGA theme, one theme per color scheme: pass it as `theme`, or build on it with `extendChatTheme`.
 *
 * @example
 * import { dga } from "@webmcp-agents/chat/themes/dga";
 * <AgentChat theme={dga()} />
 */
export function dga(options: DgaThemeOptions = {}): { light: ChatTheme; dark: ChatTheme } {
  void options;
  return { light: {}, dark: {} };
}
