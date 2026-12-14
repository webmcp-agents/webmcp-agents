import { describe, expect, test } from "vitest";
import { createSentenceSplitter, sentencesOf, speakableText, splitSentences } from "../../src/voice/local/speaker/sentences";

describe("splitSentences", () => {
  test("splits at sentence ends, not at decimals, abbreviations, initials or list numbers", () => {
    expect(splitSentences("Dr. Lee replied. The total is 3.5 kg! Ready? Yes…")).toEqual([
      "Dr. Lee replied.",
      "The total is 3.5 kg!",
      "Ready?",
      "Yes…",
    ]);
    expect(splitSentences("See example.com for e.g. sizes. Then J. Smith signs.")).toEqual([
      "See example.com for e.g. sizes.",
      "Then J. Smith signs.",
    ]);
    expect(splitSentences("Steps:\n1. Pick a size.\n2. Add it to the cart.")).toEqual([
      "Steps:",
      "1. Pick a size.",
      "2. Add it to the cart.",
    ]);
  });

  test("keeps closing quotes and brackets with their sentence", () => {
    expect(splitSentences('He said "done." Then (it shipped.) Next.')).toEqual(['He said "done."', "Then (it shipped.)", "Next."]);
  });

  test("Arabic, Spanish and CJK punctuation", () => {
    expect(splitSentences("تم الطلب. هل تريد شيئا آخر؟ شكرا")).toEqual(["تم الطلب.", "هل تريد شيئا آخر؟", "شكرا"]);
    expect(splitSentences("¿Listo? ¡Sí! Gracias.")).toEqual(["¿Listo?", "¡Sí!", "Gracias."]);
    expect(splitSentences("注文しました。ありがとう！")).toEqual(["注文しました。", "ありがとう！"]);
  });

  test("speaks only words: Markdown, links, code fences and empty lines are dropped", () => {
    const reply = [
      "## Your order",
      "",
      "**Done.** See [your order](/orders/42).",
      "- One mug",
      "```json",
      '{ "id": 42 }',
      "```",
      "---",
      "Call `track_order` later.",
    ].join("\n");
    expect(splitSentences(reply)).toEqual(["Your order", "Done.", "See your order.", "One mug", "Call track_order later."]);
  });

  test("cuts a sentence longer than maxChars at a clause break or a space", () => {
    const long = `${"word ".repeat(30).trim()}, ${"more ".repeat(30).trim()}.`;
    const pieces = splitSentences(long, { maxChars: 160 });
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(160);
    expect(pieces.join(" ").replace(/\s+/g, " ")).toBe(long);
    expect(pieces[0]!.endsWith(",")).toBe(true);
  });
});

describe("createSentenceSplitter", () => {
  test("a sentence is complete only once the next character shows it ended", () => {
    const split = createSentenceSplitter();
    expect(split.push("Your order is pla")).toEqual([]);
    expect(split.push("ced. It costs 3.")).toEqual(["Your order is placed."]);
    // "3." could be "3.5": held until the next character
    expect(split.push("5 euros. Than")).toEqual(["It costs 3.5 euros."]);
    expect(split.flush()).toEqual(["Than"]);
    expect(split.flush()).toEqual([]);
  });

  test("a line break ends a line; a fenced block is skipped as it streams", () => {
    const split = createSentenceSplitter();
    expect(split.push("Here:\n```\nconst a = 1.")).toEqual(["Here:"]);
    expect(split.push(" b();\n```\nDone")).toEqual([]);
    expect(split.flush()).toEqual(["Done"]);
  });

  test("speakableText", () => {
    expect(speakableText("**Done.** See [your order](/orders/42).")).toBe("Done. See your order.");
    expect(speakableText("Use snake_case and _emphasis_ ~~old~~ <b>new</b>")).toBe("Use snake_case and emphasis old new");
    expect(speakableText("![chart](x.png) | a | b |")).toBe("a b");
  });
});

describe("sentencesOf", () => {
  test("streams sentences from deltas, and stops when the signal aborts", async () => {
    async function* deltas() {
      yield "One. Tw";
      yield "o. Three";
      yield ". Four.";
    }
    const out: string[] = [];
    for await (const s of sentencesOf(deltas(), new AbortController().signal)) out.push(s);
    expect(out).toEqual(["One.", "Two.", "Three.", "Four."]);

    const controller = new AbortController();
    let releaseNext!: () => void;
    async function* slow() {
      yield "First. ";
      await new Promise<void>((resolve) => (releaseNext = resolve));
      yield "Second. ";
    }
    const got: string[] = [];
    const reading = (async () => {
      for await (const s of sentencesOf(slow(), controller.signal)) got.push(s);
    })();
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    await reading; // ends without throwing, without waiting for the stalled stream
    releaseNext?.();
    expect(got).toEqual(["First."]);
  });
});
