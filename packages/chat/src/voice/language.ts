/** Languages for every voice piece: one rule for matching a page's language against what a model handles. */
import type { VoiceLanguages } from "../types";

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
