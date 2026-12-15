import type { ChatPart } from "../customize/types";

/**
 * The CSS selector of a chat part: `[data-wa-part="<name>"]`. Hooks find the chat's own elements by part name, never
 * by `wa-chat__*` class (design D18): the class is left out when `unstyled`, the part name never is.
 */
export const partSelector = (part: ChatPart): string => `[data-wa-part="${part}"]`;
