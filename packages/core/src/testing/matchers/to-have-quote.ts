import type { AgentMessage, QuotePart } from "../../internal/types";
import type { MatcherResult, MatcherState } from "vitest";
import { hint, MatcherInputError, kindOf, show, textMatches } from "../format";

/** The quotes `received` carries, and what it is in words for the failure message. */
function quotesOf(received: unknown): { quotes: string[]; source: string } {
  // the chat, a composer or a message in the page: its quote chips (pending or sent)
  if (typeof Element !== "undefined" && received instanceof Element) {
    const chips = [...received.querySelectorAll('[data-wa-part="quoteChip"]')];
    if (received.matches('[data-wa-part="quoteChip"]')) chips.unshift(received);
    const quotes = chips.map((c) => (c.querySelector('[data-wa-part="quoteText"]') ?? c).textContent?.trim() ?? "");
    return { quotes, source: `the element <${received.tagName.toLowerCase()}>` };
  }
  // a conversation: its last user message
  if (Array.isArray(received)) {
    const user = [...(received as AgentMessage[])].reverse().find((m) => m?.role === "user");
    if (!user) return { quotes: [], source: "the conversation (it has no user message)" };
    return { quotes: partsOf(user), source: `the last user message ("${user.id}")` };
  }
  if (received && typeof received === "object" && Array.isArray((received as AgentMessage).parts)) {
    const m = received as AgentMessage;
    return { quotes: partsOf(m), source: `the message "${m.id}"` };
  }
  throw new MatcherInputError(
    `toHaveQuote takes a message (AgentMessage), a conversation (AgentMessage[]: its last user message) or an element (its quote chips); got ${kindOf(received)}.`,
  );
}

const partsOf = (m: AgentMessage): string[] => m.parts.filter((p): p is QuotePart => p.type === "quote").map((p) => p.text);

/**
 * The message carries a quote whose text contains this string, matches this RegExp or satisfies this asymmetric
 * matcher. Takes an `AgentMessage`, a conversation (`session.messages`: its last user message) or an element (the
 * chat, its composer or a message: the quote chips in it). The failure lists the quotes it did carry.
 *
 * @example
 * expect(session.messages).toHaveQuote("dishwasher safe");
 * expect(document.querySelector(".wa-chat")!).toHaveQuote(/350 ml/);
 */
export function toHaveQuote(this: MatcherState, received: unknown, expected: unknown): MatcherResult {
  if (expected === undefined)
    throw new MatcherInputError("toHaveQuote takes the expected quote: a string it contains, a RegExp or an asymmetric matcher.");
  const { quotes, source } = quotesOf(received);
  const found = quotes.find((q) => textMatches(this, q, expected));
  const pass = found !== undefined;
  const head = hint(this, "toHaveQuote", [expected]);
  const list = quotes.length ? quotes.map((q, i) => `    ${i + 1}. ${show(q, 120)}`).join("\n") : "    (none)";
  return {
    pass,
    message: () =>
      this.isNot
        ? `${head}\n\n  Expected ${source} to carry no quote matching ${show(expected)}, but it does: ${show(found, 200)}`
        : `${head}\n\n  Expected ${source} to carry a quote matching ${show(expected)}.\n  Its quotes:\n${list}`,
  };
}
