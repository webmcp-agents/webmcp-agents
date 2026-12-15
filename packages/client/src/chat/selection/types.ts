/** The shapes of text selection: the prop's options, a pending quote, and where the quote button goes. */
import type { QuoteInput } from "@webmcp-agents/core/internal";

/**
 * `textSelection` on `<AgentChat>` as an object (`true` is `{}`): the person can select text on the page and quote it
 * into the message, as a chip, while the chat is open.
 */
export interface TextSelectionOptions {
  /**
   * The keyboard shortcut that quotes the current selection, as `"Alt+Shift+Q"`: modifiers (`Alt`, `Shift`, `Ctrl`,
   * `Meta`; `Option` and `Cmd` are aliases) joined by `+`, then one key (a letter, a digit, or a key name such as
   * `"Enter"`). Letters and digits match the physical key, so Alt on macOS (which changes the character) still works.
   * `false` removes it. Default `"Alt+Shift+Q"` (the devtools take Alt+Shift+A).
   */
  shortcut?: string | false;
}

/** A quote waiting in the composer: what will be sent (`QuoteInput`) plus its chip's id. */
export interface PendingQuote extends QuoteInput {
  /** Stable for the chip's lifetime: the key, and what `remove` takes. */
  id: string;
}

/**
 * A selection the quote button is offered for: where it ends on screen, in viewport pixels. `placeQuoteButton` turns it
 * into the button's position for a given size.
 */
export interface QuoteOffer {
  /** The box of the selection's last line (or of the text field holding it). */
  rect: { top: number; right: number; bottom: number; left: number };
  /** The selection was made by touch: the button sits below the last line, clear of the handles and the system menu. */
  touch: boolean;
  /** The text where the selection ends is right to left: its end is the line's left edge. */
  rtl: boolean;
}

/** Why the last attempt to add a quote did nothing, for the visible note and the live region. */
export type QuoteRefusal = "limit" | "duplicate";
