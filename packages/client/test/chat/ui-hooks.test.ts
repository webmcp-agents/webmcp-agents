/**
 * The catalog's hooks without a DOM (design D7): each is rendered once through `renderToString` in a probe, and what it
 * returned is checked; pure helpers are called directly. Focus, state changes and effects are browser tests
 * (`ui-a11y.browser.test.tsx`).
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { pickedIds } from "../../src/chat/ui/hooks/use-ask-choice";
import { useAskConfirmation } from "../../src/chat/ui/hooks/use-ask-confirmation";
import { type FormField, readForm } from "../../src/chat/ui/hooks/use-ask-form";
import { paragraphs } from "../../src/chat/ui/hooks/use-shared";
import { useShowCard } from "../../src/chat/ui/hooks/use-show-card";
import { useShowList } from "../../src/chat/ui/hooks/use-show-list";
import { useShowNotice } from "../../src/chat/ui/hooks/use-show-notice";
import { useShowTable } from "../../src/chat/ui/hooks/use-show-table";
import type { ChatComponentProps, ChatComponentResult, ChatComponentState } from "../../src/chat/ui/types";

/** Calls `hook` with `props` while rendering and keeps what it returned in `out.value`. */
function Probe<P, R>({ hook, props, out }: { hook: (props: P) => R; props: P; out: { value?: R } }) {
  out.value = hook(props);
  return null;
}

/** Renders `hook` once with `props` (server render: no DOM) and returns what it returned. */
function run<P, R>(hook: (props: P) => R, props: P): R {
  const out: { value?: R } = {};
  renderToString(createElement(Probe<P, R>, { hook, props, out }));
  return out.value as R;
}

/** A call's props as the chat hands them over; `answer` is a spy. */
function call<I>(input: I, state: ChatComponentState = "waiting", result?: ChatComponentResult) {
  const answer = vi.fn();
  return { props: { id: "c1", input, state, result, answer } as ChatComponentProps<I, any>, answer };
}

describe("ask_confirmation", () => {
  it("shows its buttons while waiting or pending, and answers accept / decline", () => {
    const { props, answer } = call({ question: "Go?" });
    const s = run(useAskConfirmation, props);
    expect(s).toMatchObject({ showButtons: true, open: true });
    s.accept();
    s.decline();
    expect(answer.mock.calls).toEqual([["accept"], ["decline"]]);
    expect(run(useAskConfirmation, call({ question: "Go?" }, "pending").props)).toMatchObject({ showButtons: true, open: false });
  });

  it("drops its buttons once answered or dismissed: the note is what is left (K1)", () => {
    expect(run(useAskConfirmation, call({ question: "Go?" }, "answered", { outcome: "accept" }).props).showButtons).toBe(false);
    expect(run(useAskConfirmation, call({ question: "Go?" }, "dismissed").props).showButtons).toBe(false);
  });
});

describe("ask_choice and ask_form helpers", () => {
  it("pickedIds reads an answered call's ids", () => {
    expect(pickedIds({ outcome: "accept", value: "exp" })).toEqual(["exp"]);
    expect(pickedIds({ outcome: "accept", value: ["a", 3, "b"] })).toEqual(["a", "b"]);
    expect(pickedIds({ outcome: "decline" })).toEqual([]);
    expect(pickedIds(undefined)).toEqual([]);
  });

  it("readForm: values by name, null for an empty optional field, an error per wrong field", () => {
    const fields: FormField[] = [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "qty", label: "Qty", type: "number" },
      { name: "email", label: "Email", type: "email" },
      { name: "gift", label: "Gift", type: "boolean" },
      { name: "note", label: "Note", type: "text" },
    ];
    expect(readForm(fields, { name: " ", qty: "x", email: "nope", gift: true, note: "" })).toEqual({
      values: { name: null, qty: Number.NaN, email: "nope", gift: true, note: null },
      errors: { name: "ui.fieldRequired", qty: "ui.invalidNumber", email: "ui.invalidEmail" },
    });
    expect(readForm(fields, { name: "Ann", qty: "2", email: "a@b.co", gift: false, note: "hi" }).errors).toEqual({});
  });

  it("paragraphs split at blank lines and drop empty ones", () => {
    expect(paragraphs("one\n\n\ntwo\nlines\n\n  ")).toEqual(["one", "two\nlines"]);
    expect(paragraphs(undefined)).toEqual([]);
  });
});

describe("show_list and show_card", () => {
  it("a selectable list's items are buttons until answered; then the pick is named", () => {
    const input = { selectable: true, items: [{ id: "a", title: "First" }] };
    expect(run(useShowList, call(input).props)).toMatchObject({ pickable: true, open: true, chosen: undefined });
    const answered = run(useShowList, call(input, "answered", { outcome: "accept", value: "a" }).props);
    expect(answered).toMatchObject({ pickable: false, chosen: "a", answered: "First" });
    expect(run(useShowList, call({ items: input.items }).props).pickable).toBe(false);
  });

  it("a card's action is a link only while waiting with a safe URL; actions go once answered", () => {
    const input = {
      title: "Mug",
      actions: [
        { id: "out", label: "Open", url: "https://example.com/mug" },
        { id: "bad", label: "Bad", url: "javascript:alert(1)" },
      ],
    };
    const { props, answer } = call(input);
    const s = run(useShowCard, props);
    expect(s.isLink(input.actions[0]!)).toBe(true);
    expect(s.isLink(input.actions[1]!)).toBe(false);
    s.choose("out");
    expect(answer).toHaveBeenCalledWith("accept", "out");
    expect(run(useShowCard, call(input, "pending").props).isLink(input.actions[0]!)).toBe(false);
    const answered = run(useShowCard, call(input, "answered", { outcome: "accept", value: "out" }).props);
    expect(answered).toMatchObject({ showActions: false, asks: true, answered: "Open" });
  });
});

describe("show_table and show_notice", () => {
  it("pads every row to one cell per column", () => {
    const s = run(useShowTable, call({ columns: [{ label: "A" }, { label: "B" }], rows: [["1"], ["2", "3", "extra"]] }).props);
    expect(s.rows).toEqual([
      ["1", ""],
      ["2", "3"],
    ]);
  });

  it("maps each tone to a look, a role and an icon: only an error is an alert (K5)", () => {
    const tone = (t?: "info" | "success" | "warning" | "error") => run(useShowNotice, call({ text: "x", tone: t }).props);
    expect(tone()).toEqual({ tone: "info", variant: "default", role: "status", icon: "info" });
    expect(tone("success")).toEqual({ tone: "success", variant: "success", role: "status", icon: "check" });
    expect(tone("warning")).toEqual({ tone: "warning", variant: "default", role: "status", icon: "alert" });
    expect(tone("error")).toEqual({ tone: "error", variant: "destructive", role: "alert", icon: "alert" });
  });
});
