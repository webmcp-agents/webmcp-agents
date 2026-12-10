/**
 * The quote shortcut (R-SEL-3, D19): `"Alt+Shift+Q"` by default, any combination of `Alt`, `Shift`, `Ctrl` and `Meta`
 * plus one key. Letters and digits match `KeyboardEvent.code` (the physical key: Alt on macOS changes `key`), other
 * keys match `key`.
 */

/** The default shortcut (the devtools use Alt+Shift+A). */
export const DEFAULT_QUOTE_SHORTCUT = "Alt+Shift+Q";

/** A parsed shortcut. */
export interface Shortcut {
  alt: boolean;
  shift: boolean;
  ctrl: boolean;
  meta: boolean;
  /** `KeyQ`, `Digit1`, or undefined for a named key. */
  code?: string;
  /** A named key (`"Enter"`, `"/"`), lowercased, when `code` is undefined. */
  key?: string;
}

const ALIASES: Record<string, keyof Omit<Shortcut, "code" | "key">> = {
  alt: "alt",
  option: "alt",
  shift: "shift",
  ctrl: "ctrl",
  control: "ctrl",
  meta: "meta",
  cmd: "meta",
  command: "meta",
};

/** Parse `"Alt+Shift+Q"`; null for a string with no key (or with two). */
export function parseShortcut(combo: string): Shortcut | null {
  const shortcut: Shortcut = { alt: false, shift: false, ctrl: false, meta: false };
  let main: string | undefined;
  // "+" alone as the key: "Ctrl++"
  const tokens = combo.trim().endsWith("++") ? [...combo.trim().slice(0, -2).split("+"), "+"] : combo.split("+");
  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;
    const modifier = ALIASES[token.toLowerCase()];
    if (modifier) shortcut[modifier] = true;
    else if (main === undefined) main = token;
    else return null;
  }
  if (main === undefined) return null;
  if (/^[a-z]$/i.test(main)) shortcut.code = `Key${main.toUpperCase()}`;
  else if (/^[0-9]$/.test(main)) shortcut.code = `Digit${main}`;
  else shortcut.key = main.toLowerCase();
  return shortcut;
}

/** True when `e` is exactly `shortcut` (the modifiers must match, not only be included). */
export function matchesShortcut(e: KeyboardEvent, shortcut: Shortcut): boolean {
  if (e.altKey !== shortcut.alt || e.shiftKey !== shortcut.shift || e.ctrlKey !== shortcut.ctrl || e.metaKey !== shortcut.meta)
    return false;
  if (shortcut.code) return e.code === shortcut.code;
  return e.key.toLowerCase() === shortcut.key;
}
