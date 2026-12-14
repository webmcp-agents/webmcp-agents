/** Languages for every voice piece: one rule for matching a page's language against what a model handles. */
import type { VoiceLanguages } from "../internal/types";

/** A BCP 47 tag's primary subtag, lower case: `"es-ES"` → `"es"`. */
export const primaryLanguage = (tag: string): string => tag.trim().split(/[-_]/)[0]!.toLowerCase();

/** Whether `languages` covers `tag`, matched on the primary subtag (`"es"` covers `"es-ES"`); `"any"` covers all. */
export function supportsLanguage(languages: VoiceLanguages | undefined, tag: string): boolean {
  if (!languages || languages === "any") return true;
  const primary = primaryLanguage(tag);
  return languages.some((l) => primaryLanguage(l) === primary);
}

/**
 * The language's name in the page's language (`"ar"` on an English page → "Arabic"), for messages such as "this model
 * doesn't support Arabic". Falls back to the tag where `Intl.DisplayNames` is missing.
 */
export function languageName(tag: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(primaryLanguage(tag)) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * `voiceLanguage="auto"`: dictation sends no language, so a multilingual transcriber (`languages: "any"`) detects
 * what the person speaks; read-aloud reads each reply in the language its script shows, else the chat's locale.
 */
export const AUTO_LANGUAGE = "auto";

/** Scripts that name one language well enough to pick a voice: the first language in each is the one picked. */
const SCRIPTS: ReadonlyArray<{ test: RegExp; languages: readonly string[] }> = [
  { test: /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u, languages: ["ar", "fa", "ur", "ps", "ku", "sd", "ug"] },
  { test: /[֐-׿]/u, languages: ["he", "yi"] },
  { test: /[Ѐ-ӿ]/u, languages: ["ru", "uk", "bg", "sr", "be", "mk", "kk", "ky", "mn", "tg"] },
  { test: /[Ͱ-Ͽ]/u, languages: ["el"] },
  { test: /[가-힯ᄀ-ᇿ]/u, languages: ["ko"] },
  { test: /[぀-ヿ]/u, languages: ["ja"] },
  { test: /[一-鿿]/u, languages: ["zh", "ja"] },
  { test: /[฀-๿]/u, languages: ["th"] },
  { test: /[ऀ-ॿ]/u, languages: ["hi", "mr", "ne"] },
];

/**
 * The language to read `text` in: `fallback` when the text's script fits it (Latin text, or Persian on a `fa` page
 * reading Arabic script), else the language the text's main script names (an Arabic reply on an English page → `"ar"`).
 * A reply in voice mode follows the person's language, not the page's.
 */
export function textLanguage(text: string, fallback: string): string {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return fallback;
  let best: (typeof SCRIPTS)[number] | undefined;
  let bestCount = 0;
  for (const script of SCRIPTS) {
    const count = letters.filter((c) => script.test.test(c)).length;
    if (count > bestCount) {
      best = script;
      bestCount = count;
    }
  }
  // mostly Latin (or a script not listed): the fallback
  if (!best || bestCount * 2 < letters.length) return fallback;
  const primary = primaryLanguage(fallback);
  return best.languages.includes(primary) ? fallback : best.languages[0]!;
}
