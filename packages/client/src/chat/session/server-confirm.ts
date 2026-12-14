/**
 * A `confirm: true` server tool asked in the chat (D12, R-STOOL-6, R-HITL-7). The server stops the step at the call
 * and seals its input; the run parks the call as `awaiting-answer` on the session's chat-tool registry; the card's
 * native Confirm and Decline answer it, and only with the person's own trusted click inside library UI. The answer
 * goes back with the next request, which runs the tool (Confirm) or tells the model the person said no (Decline).
 *
 * Nothing here confirms on a script's behalf: `answerServerCall` takes the click's event and checks it.
 */
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import { type ChatToolRegistry, waitForAnswer } from "./chat-tools";
import type { ToolOutput } from "@webmcp-agents/core/internal";

/** What the model reads when the person declined a server call (a page tool's decline reads the same way). */
const declined = (tool: string): ToolOutput => ({
  content: [
    {
      type: "text",
      text: `Error [cancelled]: "${tool}" was waiting for the user's confirmation; the user declined. Do not call it again unless they ask.`,
    },
  ],
  isError: true,
  structuredContent: { outcome: "decline" },
});

/** The approval the next request carries: the server runs the call with its sealed input. */
const approval: ToolOutput = { content: [{ type: "text", text: "The user confirmed." }], structuredContent: { outcome: "accept" } };

/** What a waiting server call answers when there is no chat to ask in (`agent.invoke`, `useWebAgent`). */
const noChat = (tool: string): ToolOutput => ({
  content: [
    {
      type: "text",
      text: `Error [needs_user]: "${tool}" needs the user's Confirm in the chat, and this run has no chat to ask in. Tell the user to do it in the chat.`,
    },
  ],
  isError: true,
});

/**
 * Wait for the person's answer to a server call (`registry`'s pending call `id`): the approval, the decline, or the
 * cancellation when the run stops or the person writes instead. `onWait` marks the call `awaiting-answer`.
 */
export function askServerConfirm(
  registry: ChatToolRegistry | undefined,
  call: { id: string; name: string },
  signal: AbortSignal,
  onWait: () => void,
): Promise<ToolOutput> {
  if (!registry) return Promise.resolve(noChat(call.name));
  onWait();
  return waitForAnswer(registry, call.id, signal);
}

/**
 * Answer the waiting server call `callId` from a click on its card: only a trusted event (the person's own click, or
 * Enter / Space on the focused button) whose target sits inside library UI (`[data-web-agents-ui]`) counts. A script's
 * `.click()`, a synthetic event or a stand-in object answers nothing. True when it answered.
 */
export function answerServerCall(
  registry: ChatToolRegistry,
  call: { id: string; name: string },
  approve: boolean,
  event: unknown,
): boolean {
  if (typeof Event === "undefined" || !(event instanceof Event) || event.isTrusted !== true) return false;
  const target = event.target;
  if (!(target instanceof Element) || !target.closest(`[${UI_HOST_ATTR}]`)) return false;
  return registry.answer(call.id, approve ? approval : declined(call.name));
}
