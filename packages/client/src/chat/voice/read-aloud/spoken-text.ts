/**
 * What read-aloud says of a message (R-TTS-3): its text parts and nothing else. Tool cards, reasoning, catalog
 * components, quotes and error details are other parts (or not parts at all), so they never reach the speaker; a
 * reply that only repeats a sub-agent's answer word for word is left out, as the message list leaves it out.
 */
import { delegateAnswer } from "../../components/ToolCallCard";
import type { AgentMessage } from "@webmcp-agents/core/internal";

const normalize = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * The words read-aloud speaks for `message`, its text parts joined by blank lines; `""` when it has none (then it gets
 * no read-aloud control). Markdown stays: the speaker reduces it to words.
 *
 * @example
 * spokenText({ role: "assistant", parts: [toolPart, { type: "text", text: "Your order is placed." }] });
 * // "Your order is placed."
 */
export function spokenText(message: AgentMessage): string {
  const answers = new Set<string>();
  const texts: string[] = [];
  for (const part of message.parts) {
    if (part.type === "tool") {
      const answer = delegateAnswer(part);
      if (answer) answers.add(answer);
    } else if (part.type === "text" && part.text.trim() && !answers.has(normalize(part.text))) {
      texts.push(part.text.trim());
    }
  }
  return texts.join("\n\n");
}
