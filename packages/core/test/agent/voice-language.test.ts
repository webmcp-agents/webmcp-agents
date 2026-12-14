import { describe, expect, it } from "vitest";
import { textLanguage } from "../../src/agent/language";

describe("textLanguage", () => {
  it("keeps the chat's language for Latin text, or text with no letters", () => {
    expect(textLanguage("Your navy coat is in the cart.", "en")).toBe("en");
    expect(textLanguage("Tu abrigo está en el carrito.", "en")).toBe("en");
    expect(textLanguage("42 — 7", "ar")).toBe("ar");
  });

  it("names the language a reply's script shows when it is not the chat's", () => {
    expect(textLanguage("وجدت معطفًا كحليًا بسعر 89 دولارًا.", "en")).toBe("ar");
    expect(textLanguage("Нашёл тёмно-синее пальто.", "en-US")).toBe("ru");
    expect(textLanguage("ネイビーのコートを見つけました。", "en")).toBe("ja");
  });

  it("keeps a chat language that writes in that script", () => {
    expect(textLanguage("یک کت سرمه‌ای پیدا کردم.", "fa-IR")).toBe("fa-IR");
    expect(textLanguage("Знайшов темно-синє пальто.", "uk")).toBe("uk");
  });

  it("follows the main script: a few Arabic words in an English reply stay English", () => {
    expect(textLanguage("The product is called جاكيت in the catalog, and it costs 89 dollars.", "en")).toBe("en");
  });
});
