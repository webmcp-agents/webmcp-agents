/**
 * R-UI-13, a preset: the built-in components are drawn from the chat's own controls, so a theme (a preset is a
 * `{ light, dark }` theme like this one) reaches an `ask_form` field, its error, its Submit button and its focused
 * border with no extra work.
 */
import { modelContext, test, until } from "@webmcp-agents/core/testing";
import { mockAdapter, text, toolCall } from "../../src/testing";
import { beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import type { ChatTheme } from "../../src/chat/customize/types";
import { catalog } from "../../src/chat/ui";

/** A computed colour as sRGB 0–255, whatever notation the browser reports it in. */
function rgb(color: string): [number, number, number] {
  const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r ?? 0, g ?? 0, b ?? 0];
}

const light: ChatTheme = {
  color: {
    accent: "#0f62fe",
    accentInk: "#ffffff",
    inputLine: "#8a3ffc",
    inputLineFocus: "#007d79",
    danger: "#da1e28",
  },
};
/** The preset's shape: one theme per scheme. The dark one must not leak into a light chat. */
const preset = { light, dark: { color: { accent: "#78a9ff", inputLine: "#be95ff" } } };

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const form = () => host().querySelector<HTMLElement>('[data-wa-part="uiComponent"][data-component="ask_form"]');

describe("a preset reaches the catalog's controls (R-UI-13)", () => {
  beforeAll(() => modelContext());

  test("ask_form's fields, Submit, focus border and error use the preset's light values", async () => {
    const input = {
      title: "Delivery",
      fields: [
        { name: "note", label: "Note", type: "text" },
        { name: "name", label: "Name", type: "text", required: true },
      ],
    };
    const adapter = mockAdapter([toolCall("ask_form", input, { id: "f1" }), text("Thanks.")]);
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} colorScheme="light" theme={preset} ui={catalog} />);
    await userEvent.type(host().querySelector("textarea")!, "deliver{Enter}");
    await until(() => form()?.dataset.state === "waiting", 3000, "the form");

    const note = form()!.querySelector<HTMLInputElement>('input[name="note"]')!;
    const submit = form()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    // at rest: the field's border and the primary button
    expect(rgb(getComputedStyle(note).borderTopColor)).toEqual([0x8a, 0x3f, 0xfc]);
    expect(rgb(getComputedStyle(submit).backgroundColor)).toEqual([0x0f, 0x62, 0xfe]);
    expect(rgb(getComputedStyle(submit).color)).toEqual([0xff, 0xff, 0xff]);
    // focused: the focus border
    await userEvent.click(note);
    await until(() => note.hasAttribute("data-focused"), 2000, "the field focused");
    // the border eases to the focus colour (`motion.durationUnderline`)
    const focusBorder = () => rgb(getComputedStyle(note).borderTopColor).join();
    await until(() => focusBorder() === "0,125,121", 2000).catch(() => undefined);
    expect(rgb(getComputedStyle(note).borderTopColor)).toEqual([0x00, 0x7d, 0x79]);
    // an empty required field: its error in the danger colour
    await userEvent.click(submit);
    await until(() => form()!.querySelector('[data-wa-part="uiError"]') !== null, 2000, "the error");
    const error = form()!.querySelector<HTMLElement>('[data-wa-part="uiError"]')!;
    expect(rgb(getComputedStyle(error).color)).toEqual([0xda, 0x1e, 0x28]);
  });
});
