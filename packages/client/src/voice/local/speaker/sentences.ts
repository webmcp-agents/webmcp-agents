/**
 * Sentences: what every speaker synthesises one at a time (R-TTS-4). A whole message is split at once; a reply that is
 * still streaming is split as its deltas arrive, so its first sentence is spoken while the model writes the rest.
 *
 * The text a chat message holds is Markdown. Only its words are spoken: emphasis markers, link targets, list bullets,
 * heading marks, code fences and HTML tags are dropped before a sentence leaves the splitter.
 */

/** Options for {@link splitSentences} and {@link createSentenceSplitter}. */
export interface SentenceOptions {
  /**
   * The longest piece handed to a synthesiser, in characters. A longer sentence is cut at its last clause break (a
   * comma, a semicolon, a dash) or space before the limit. Default 300, the chunk size Supertonic 3 is trained on.
   */
  maxChars?: number;
}

/** Splits text that arrives in pieces: `push` returns the sentences each piece completes, `flush` the rest. */
export interface SentenceSplitter {
  /** Add the next piece of text; returns the sentences it completed, in order (often none). */
  push(delta: string): string[];
  /** The text is over: returns what is left as sentences, and empties the splitter. */
  flush(): string[];
}

/** The default `maxChars`. */
export const SENTENCE_MAX_CHARS = 300;

// Terminal punctuation: Latin, Arabic (؟ ۔ ؛ is a clause break, not an end), CJK full-width, the ellipsis character.
const TERMINAL = /[.!?…؟۔。！？]/;
// Ends that need no space after them: CJK writes the next sentence right after the full stop.
const CJK_TERMINAL = /[。！？]/;
// What may follow the punctuation and still belong to the sentence: closing quotes and brackets, and Markdown's
// emphasis and code markers ("**Done.** Next").
const CLOSER = /["'”’»)\]}」』】〉》›*_`~]/;
const CLOSERS = new RegExp(CLOSER.source, "g");
// Abbreviations whose full stop does not end a sentence (compared in lower case, without the dot).
const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "vs",
  "etc",
  "e.g",
  "i.e",
  "inc",
  "ltd",
  "co",
  "corp",
  "ave",
  "blvd",
  "no",
  "approx",
  "dept",
  "fig",
  "sra",
  "dra",
  "ud",
  "uds",
]);

/**
 * Where the sentence that ends at the punctuation run `text[start..end)` stops, or -1 when it does not end there. `final`:
 * no more text will come, so the end of the string counts as whitespace.
 */
function boundaryAfter(text: string, start: number, final: boolean): number {
  let end = start;
  while (end < text.length && TERMINAL.test(text[end]!)) end++;
  while (end < text.length && CLOSER.test(text[end]!)) end++;
  const run = text.slice(start, end);
  if (end >= text.length) return final ? end : -1;
  const next = text[end]!;
  if (CJK_TERMINAL.test(run)) return end;
  if (!/\s/.test(next)) return -1; // "3.5", "example.com", "e.g.x": not an end
  if (run.replace(CLOSERS, "") === ".") {
    // a lone full stop: an abbreviation or an initial ("J. Smith") does not end the sentence
    const word = /([\p{L}.]+)$/u.exec(text.slice(0, start))?.[1] ?? "";
    const bare = word.toLowerCase().replace(/^\.+/, "");
    if (ABBREVIATIONS.has(bare)) return -1;
    if (/^\p{Lu}$/u.test(word)) return -1;
    // a numbered list item ("1. Buy milk") is one sentence with its number
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    if (/^\s*\d{1,3}$/.test(text.slice(lineStart, start))) return -1;
  }
  return end;
}

/**
 * The Markdown in a sentence turned into the words a person would read out: link text without its target, no
 * emphasis or code markers, no bullets, heading marks, table bars or HTML tags. Whitespace collapsed.
 *
 * @example
 * speakableText("**Done.** See [your order](/orders/42)."); // "Done. See your order."
 */
export function speakableText(markdown: string): string {
  return (
    markdown
      // images say nothing; links say their text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>\n]+>/g, " ")
      // code fences and their language tag; inline code keeps its text
      .replace(/```[^\n]*\n?/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      // line-start marks: headings, quotes, bullets, numbered items keep their number
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]*>[ \t]?/gm, "")
      .replace(/^[ \t]*[-*+][ \t]+/gm, "")
      // emphasis and strike markers, table bars and rules
      .replace(/(\*\*|__|~~|\*|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}]))/gu, "")
      .replace(/^[ \t]*[-=|: ]{3,}[ \t]*$/gm, " ")
      .replace(/\|/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Cut one long sentence into pieces of at most `max` characters, at clause breaks or spaces. */
function cutLong(sentence: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let at = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf("، "), window.lastIndexOf(" – "));
    if (at > max / 3) at += 1;
    else at = window.lastIndexOf(" ");
    if (at <= 0) at = max; // one unbroken word: cut it
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** A finished raw sentence → zero or more speakable pieces. */
function finish(raw: string, max: number): string[] {
  const words = speakableText(raw);
  if (!/[\p{L}\p{N}]/u.test(words)) return []; // punctuation, a rule, an empty bullet: nothing to say
  return cutLong(words, max);
}

/**
 * Creates a splitter for text that arrives in pieces (a streaming reply). A sentence is complete at its terminal
 * punctuation once the next character shows it was not a decimal point or an abbreviation, or at a line break.
 *
 * @example
 * const split = createSentenceSplitter();
 * split.push("Your order is pla"); // []
 * split.push("ced. It ships tom"); // ["Your order is placed."]
 * split.flush(); // ["It ships tom"]
 */
export function createSentenceSplitter(options: SentenceOptions = {}): SentenceSplitter {
  const max = Math.max(20, options.maxChars ?? SENTENCE_MAX_CHARS);
  let buffer = "";
  let inFence = false;

  const take = (final: boolean): string[] => {
    const out: string[] = [];
    let from = 0;
    let i = 0;
    while (i < buffer.length) {
      const ch = buffer[i]!;
      if (ch === "\n") {
        // a line break ends what came before it; a fenced code block is skipped whole
        const line = buffer.slice(from, i);
        if (/^\s*```/.test(line)) inFence = !inFence;
        else if (!inFence) out.push(...finish(line, max));
        from = i + 1;
        i++;
        continue;
      }
      if (!inFence && TERMINAL.test(ch)) {
        const end = boundaryAfter(buffer, i, final);
        if (end === -1) {
          // not an end, or not known yet: skip the punctuation run (the rest waits for more text)
          let j = i;
          while (j < buffer.length && TERMINAL.test(buffer[j]!)) j++;
          if (j >= buffer.length && !final) break;
          i = j;
          continue;
        }
        out.push(...finish(buffer.slice(from, end), max));
        from = end;
        i = end;
        continue;
      }
      i++;
    }
    buffer = buffer.slice(from);
    if (final) {
      const line = buffer;
      buffer = "";
      if (!/^\s*```/.test(line) && !inFence) out.push(...finish(line, max));
      inFence = false;
    } else if (!inFence && buffer.length > max * 2) {
      // a very long run with no end yet: speak what is safely before the last space rather than wait
      const at = buffer.lastIndexOf(" ", max);
      if (at > 0) {
        out.push(...finish(buffer.slice(0, at), max));
        buffer = buffer.slice(at + 1);
      }
    }
    return out;
  };

  return {
    push(delta) {
      buffer += delta;
      return take(false);
    },
    flush() {
      return take(true);
    },
  };
}

/**
 * The sentences of a whole text, in order, each at most `maxChars` long and holding only words to speak.
 *
 * @example
 * splitSentences("Dr. Lee replied. The total is 3.5 kg! Ready?"); // ["Dr. Lee replied.", "The total is 3.5 kg!", "Ready?"]
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function splitSentences(text: string, options: SentenceOptions = {}): string[] {
  const splitter = createSentenceSplitter(options);
  return [...splitter.push(text), ...splitter.flush()];
}

/** Resolves `undefined` when `signal` aborts first (never rejects for the abort). */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  return new Promise<T | undefined>((resolve, reject) => {
    const onAbort = () => resolve(undefined);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * The sentences of `text` (a whole message, or deltas as they stream) as they complete. Ends without throwing when
 * `signal` aborts.
 */
export async function* sentencesOf(
  text: string | AsyncIterable<string>,
  signal: AbortSignal,
  options: SentenceOptions = {},
): AsyncGenerator<string> {
  if (signal.aborted) return;
  if (typeof text === "string") {
    for (const sentence of splitSentences(text, options)) {
      if (signal.aborted) return;
      yield sentence;
    }
    return;
  }
  const splitter = createSentenceSplitter(options);
  const iterator = text[Symbol.asyncIterator]();
  try {
    while (true) {
      const next = await untilAborted(iterator.next(), signal);
      if (!next || signal.aborted) return;
      if (next.done) break;
      for (const sentence of splitter.push(next.value)) {
        if (signal.aborted) return;
        yield sentence;
      }
    }
    for (const sentence of splitter.flush()) {
      if (signal.aborted) return;
      yield sentence;
    }
  } finally {
    void iterator.return?.()?.catch(() => {});
  }
}

export { untilAborted };
