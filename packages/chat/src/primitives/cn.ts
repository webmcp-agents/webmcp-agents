/**
 * `cn`: joins class names and resolves conflicts between the chat's `wa:` utilities, last one wins
 * (`cn("wa:h-8", "wa:h-auto")` → `"wa:h-auto"`). What shadcn's `cn` does, configured for the prefix and for the theme
 * names of `styles/chat.tailwind.css`, so `wa:text-title` is read as a size and `wa:rounded-control` as a radius.
 * Classes without the prefix (an app's own, through `classNames`) are kept as they are. Internal to the package.
 */
import { type ClassNameValue, extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  prefix: "wa",
  extend: {
    theme: {
      text: ["small", "title"],
      radius: ["control", "card", "bubble", "panel", "launcher", "pill", "composer"],
      shadow: ["control", "chip", "card", "panel", "launcher"],
      spacing: [
        "xxs",
        "xs",
        "sm",
        "md",
        "lg",
        "xl",
        "xxl",
        "pad",
        "control-sm",
        "control-md",
        "control-lg",
        "target",
        "icon",
        "button",
        "border",
        "input-min",
        "input-max",
        "dot",
        "progress",
        "handle",
        "wave-bar",
        "status-max",
        "bubble-max",
      ],
    },
  },
});

/** A class list: strings, falsy values (left out) and nested lists. */
export type ClassValue = ClassNameValue;

/** The classes joined, later `wa:` utilities winning over earlier ones that set the same property. */
export function cn(...inputs: ClassValue[]): string {
  return merge(...inputs);
}
