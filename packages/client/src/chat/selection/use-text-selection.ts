/**
 * Text selection for the composer (R-SEL-1 to 4, 9, 11): the quote button's offer, the shortcut, the pending quotes
 * (chips) with their highlight, and what to announce. `<AgentChat textSelection>` wires it in a few lines: pass the
 * controls to `QuoteButton` and `QuoteChips` as one object (`quoting={…}`), call `onComposerKeyDown` first in the
 * message box's keydown, and send `inputs` with the text, then `clear()`.
 */
import { type KeyboardEvent as ReactKeyboardEvent, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTranslator } from "../customize/translate";
import type { Translate } from "../customize/types";
import type { AgentChat } from "../session/use-agent-chat";
import { LIMITS } from "@webmcp-agents/core/internal";
import type { QuoteInput } from "@webmcp-agents/core/internal";
import { type Captured, readSelection } from "./capture";
import { clearQuoteHighlight, setQuoteHighlight } from "./highlight";
import { addQuote, toQuoteInputs } from "./quotes";
import { DEFAULT_QUOTE_SHORTCUT, parseShortcut } from "./shortcut";
import type { PendingQuote, QuoteOffer, QuoteRefusal, TextSelectionOptions } from "./types";
import { type SelectionWatcher, watchSelection } from "./watcher";

/** What `useTextSelection` takes. */
export interface UseTextSelectionOptions {
  /** The chat (`useAgentChat()`): its words for the announcements and the limit note. Default: none (then `t`). */
  chat?: Pick<AgentChat, "t">;
  /**
   * `true` or options turn it on (`<AgentChat textSelection>`); `false` turns it off: no listener, no button, no
   * shortcut. Default: on when called with `chat` (a custom chat that calls this hook quotes), else off.
   */
  textSelection?: boolean | TextSelectionOptions;
  /** The panel is open: the listeners exist only then (R-SEL-1). Default true. */
  open?: boolean;
  /** The message box: it takes focus once a quote is added (R-SEL-2), and after a chip is removed. */
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** The chat's translate function, for the announcements and the limit note. Default: `chat.t`, else English. */
  t?: Translate;
}

/** What the composer and the quote button need. */
export interface TextSelectionControls {
  /** The feature is on (`textSelection` set). */
  enabled: boolean;
  /** The pending quotes, in the order they were added. */
  quotes: readonly PendingQuote[];
  /** The quotes as `session.send(text, { quotes })` takes them. */
  inputs: QuoteInput[];
  /** Where to show the quote button, or null for no button. */
  offer: QuoteOffer | null;
  /** Add the current selection as a quote, then focus the message box (the button's press). */
  quote(): void;
  /** Remove one chip (its remove button), then focus the message box. */
  remove(id: string): void;
  /**
   * The message box's keydown, called first: Backspace at the start of an empty box removes the last chip. Returns true
   * when it handled the key (its default is then prevented).
   */
  onComposerKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement> | KeyboardEvent): boolean;
  /** Empty the chips and their highlight (after a send). */
  clear(): void;
  /** Why the last quote was not added, worded, for a visible note under the chips; null when it was. */
  notice: string | null;
  /** The live region's text: "Quote added.", "Quote removed.", the limit; each said once (R-SEL-11). */
  announcement: string;
  /**
   * A quotable selection exists right now, read synchronously. The chat checks it when it opens: with one, the message
   * box does not take focus (that would drop the page's selection before the button can offer it).
   */
  selectionPending(): boolean;
}

/** The current page's path: where a quote came from (the server keeps it only as a same-origin path). */
const pagePath = (): string | undefined => (typeof location === "undefined" ? undefined : location.pathname);

/**
 * Text selection state and listeners for one chat: the quoting controls `QuoteButton` and `QuoteChips` take as one
 * object.
 *
 * @example
 * const quoting = useTextSelection({ chat, inputRef });
 * <QuoteChips quoting={quoting} />
 * <QuoteButton quoting={quoting} />
 */
export function useTextSelection({
  chat,
  textSelection = chat ? true : undefined,
  open = true,
  inputRef,
  t: givenT,
}: UseTextSelectionOptions): TextSelectionControls {
  const t = givenT ?? chat?.t ?? ENGLISH;
  const options: TextSelectionOptions | null = textSelection === true ? {} : textSelection ? textSelection : null;
  const enabled = options !== null;
  const combo = options?.shortcut === false ? false : (options?.shortcut ?? DEFAULT_QUOTE_SHORTCUT);

  const [quotes, setQuotes] = useState<readonly PendingQuote[]>([]);
  const [offer, setOffer] = useState<QuoteOffer | null>(null);
  const [refusal, setRefusal] = useState<QuoteRefusal | null>(null);
  const [said, setSaid] = useState({ text: "", n: 0 });
  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const ranges = useRef(new Map<string, Range[]>());
  const watcher = useRef<SelectionWatcher | null>(null);

  // the same sentence twice is still a change for the live region: an invisible mark alternates
  const announce = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), []);

  const focusInput = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [inputRef]);

  const add = useCallback(
    (captured: Captured) => {
      const result = addQuote(quotesRef.current, captured.text, pagePath());
      setOffer(null);
      if (result.ok) {
        ranges.current.set(result.quote.id, captured.ranges);
        quotesRef.current = result.quotes;
        setQuotes(result.quotes);
        setRefusal(null);
        announce(t("quote.added"));
      } else if (result.reason === "limit") {
        setRefusal("limit");
        announce(t("quote.limit", { max: LIMITS.quotes }));
      } else if (result.reason === "duplicate") {
        setRefusal("duplicate");
        announce(t("quote.duplicate"));
      }
      focusInput();
    },
    [announce, focusInput, t],
  );
  const addRef = useRef(add);
  addRef.current = add;

  // ---------- 1. listeners: only while on and open (R-SEL-1) ----------
  useEffect(() => {
    if (!enabled || !open || typeof document === "undefined") {
      setOffer(null);
      return;
    }
    const w = watchSelection({
      shortcut: combo === false ? null : parseShortcut(combo),
      onOffer: setOffer,
      onShortcut: (captured) => addRef.current(captured),
    });
    watcher.current = w;
    return () => {
      w.stop();
      if (watcher.current === w) watcher.current = null;
      setOffer(null);
    };
  }, [enabled, open, combo]);

  // ---------- 2. the highlight follows the chips (R-SEL-9) ----------
  useEffect(() => {
    const live = new Set(quotes.map((q) => q.id));
    for (const id of ranges.current.keys()) if (!live.has(id)) ranges.current.delete(id);
    setQuoteHighlight(quotes.flatMap((q) => ranges.current.get(q.id) ?? []));
  }, [quotes]);
  useEffect(() => () => clearQuoteHighlight(), []);

  // ---------- 3. what the composer calls ----------
  const quote = useCallback(() => {
    const captured = watcher.current?.current() ?? (typeof document === "undefined" ? null : readSelection(document));
    if (captured) add(captured);
  }, [add]);

  const removeAt = useCallback(
    (id: string) => {
      const next = quotesRef.current.filter((q) => q.id !== id);
      if (next.length === quotesRef.current.length) return;
      quotesRef.current = next;
      setQuotes(next);
      setRefusal(null);
      announce(t("quote.removed"));
    },
    [announce, t],
  );

  const remove = useCallback(
    (id: string) => {
      removeAt(id);
      focusInput();
    },
    [removeAt, focusInput],
  );

  const onComposerKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLTextAreaElement> | KeyboardEvent) => {
      if (e.key !== "Backspace" || e.altKey || e.ctrlKey || e.metaKey || !quotesRef.current.length) return false;
      const box = e.currentTarget as HTMLTextAreaElement | null;
      if (!box || box.value !== "" || box.selectionStart !== 0) return false;
      e.preventDefault();
      const last = quotesRef.current.at(-1);
      if (last) removeAt(last.id);
      return true;
    },
    [removeAt],
  );

  const clear = useCallback(() => {
    quotesRef.current = [];
    ranges.current.clear();
    setQuotes([]);
    setRefusal(null);
  }, []);

  const selectionPending = useCallback(() => enabled && typeof document !== "undefined" && readSelection(document) !== null, [enabled]);

  const inputs = useMemo(() => toQuoteInputs(quotes), [quotes]);
  const notice = refusal === "limit" ? t("quote.limit", { max: LIMITS.quotes }) : refusal === "duplicate" ? t("quote.duplicate") : null;

  return {
    enabled,
    quotes,
    inputs,
    offer: enabled && open ? offer : null,
    quote,
    remove,
    onComposerKeyDown,
    clear,
    notice,
    announcement: said.text ? `${said.text}${said.n % 2 ? "" : "​"}` : "",
    selectionPending,
  };
}

/** The words without a chat: English. */
const ENGLISH = createTranslator();
