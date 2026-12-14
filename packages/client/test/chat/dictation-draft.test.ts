import { describe, expect, it } from "vitest";
import { createDictationDraft } from "../../src/chat/voice/draft";
import { primaryLanguage, supportsLanguage } from "@webmcp-agents/core/internal";

describe("createDictationDraft (R-STT-2)", () => {
  it("inserts at the caret with spacing, keeping the person's text around it", () => {
    const draft = createDictationDraft("Please  thanks", 7, 7);
    expect(draft.apply({ text: "check my order", final: true }, "Please  thanks")).toEqual({
      value: "Please check my order thanks",
      caret: "Please check my order".length,
    });
  });

  it("replaces partial text with the phrase's final text", () => {
    const draft = createDictationDraft("");
    let state = draft.apply({ text: "add", final: false }, "");
    state = draft.apply({ text: "add two", final: false }, state.value);
    expect(state.value).toBe("add two");
    state = draft.apply({ text: "Add two mugs.", final: true }, state.value);
    expect(state.value).toBe("Add two mugs.");
    state = draft.apply({ text: "Then", final: false }, state.value);
    expect(state.value).toBe("Add two mugs. Then");
  });

  it("replaces a selection, as typing does", () => {
    const draft = createDictationDraft("buy a hat today", 6, 9);
    expect(draft.apply({ text: "mug", final: true }, "buy a hat today").value).toBe("buy a mug today");
  });

  it("keeps the person's edit made mid-dictation and goes on after the dictated text", () => {
    const draft = createDictationDraft("");
    const first = draft.apply({ text: "hello", final: true }, "");
    const edited = `${first.value} there`;
    expect(draft.apply({ text: "friend", final: true }, edited).value).toBe("hello friend there");
  });

  it("puts the box back as it was on Escape", () => {
    const draft = createDictationDraft("Note: ", 6, 6);
    const state = draft.apply({ text: "something", final: false }, "Note: ");
    expect(draft.touched).toBe(true);
    expect(draft.restore(state.value)).toEqual({ value: "Note: ", caret: 6 });
  });

  it("does not undo the person's own typing on Escape", () => {
    const draft = createDictationDraft("");
    draft.apply({ text: "hi", final: true }, "");
    expect(draft.restore("hi and mine")).toEqual({ value: "hi and mine", caret: 11 });
  });

  it("joins Arabic text without a space before Arabic punctuation", () => {
    const draft = createDictationDraft("؟", 0, 0);
    expect(draft.apply({ text: "مرحبا", final: true }, "؟").value).toBe("مرحبا؟");
  });
});

describe("dictation languages", () => {
  it("matches on the primary subtag", () => {
    expect(primaryLanguage("es-ES")).toBe("es");
    expect(supportsLanguage(["en", "es"], "es-MX")).toBe(true);
    expect(supportsLanguage(["en"], "ar")).toBe(false);
    expect(supportsLanguage("any", "ar")).toBe(true);
  });
});
