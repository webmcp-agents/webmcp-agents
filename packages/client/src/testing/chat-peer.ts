/**
 * The chat (`@webmcp-agents/client/chat` and the headless root), loaded once through `requirePeer`. The kit's modules
 * import it only as types and read its values from here, so no static value import runs before the entry's check: a
 * missing React fails with the sentence naming it, never with a bare ERR_MODULE_NOT_FOUND.
 */
import { requirePeer } from "@webmcp-agents/core/testing/internal";
import type * as Chat from "../chat/index";
import type * as Root from "../index";

type ChatModules = typeof Chat & typeof Root;

let chat: ChatModules | undefined;

/**
 * Load the chat (once). Rejects with one sentence naming React when it is not installed.
 *
 * @param by Who needs it, for that sentence (`"@webmcp-agents/client/testing"`, `"The runs fixture"`).
 */
export async function loadChat(by: string): Promise<ChatModules> {
  chat ??= await requirePeer(async () => ({ ...(await import("../index")), ...(await import("../chat/index")) }), { peer: "react", by });
  return chat;
}

/**
 * The chat's modules, for synchronous code that runs after {@link loadChat} resolved (the entry awaits it at import,
 * the `runs` fixture before it records).
 */
export function loadedChat(): ChatModules {
  if (!chat) throw new Error("The chat is not loaded yet: import from @webmcp-agents/client/testing, which loads it.");
  return chat;
}
