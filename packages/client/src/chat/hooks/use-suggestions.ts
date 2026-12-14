import { en } from "../customize/en";
import type { ToolDescriptor } from "@webmcp-agents/core/internal";

const MAX = 48;

/**
 * Up to three prompts from the page's tools (their description's first sentence), plus a general one (`fallback`,
 * the catalog's `suggestions.fallback`; English by default).
 */
export function suggestionsFor(tools: readonly ToolDescriptor[], fallback: string = en.suggestions.fallback): string[] {
  const picks: string[] = [];
  for (const t of tools) {
    const sentence = t.description
      .split(/(?<=[.!?])\s/)[0]
      ?.replace(/[.!?]$/, "")
      .trim();
    if (sentence && sentence.length <= MAX && !picks.includes(sentence)) picks.push(sentence);
    if (picks.length === 3) break;
  }
  return fallback ? [...picks, fallback] : picks;
}

/** Options of `useSuggestions`. */
export interface UseSuggestionsOptions {
  /** The prompts, in order. */
  items: readonly string[];
  /** Sends a prompt as the person's message. */
  onPick(text: string): void;
}

/** What `useSuggestions` returns: `components.Suggestions`' props. */
export interface SuggestionsState {
  /** The prompts, without blanks and repeats. */
  items: readonly string[];
  /** Sends a prompt. */
  pick(text: string): void;
}

/** The starter prompts' state: the list without blank or repeated prompts, and the press that sends one. */
export function useSuggestions({ items, onPick }: UseSuggestionsOptions): SuggestionsState {
  const shown = items.filter((s, i) => s.trim() && items.indexOf(s) === i);
  return { items: shown, pick: (text) => onPick(text) };
}
