/**
 * `user.answer(component, value)` (R-TEST-9): answers a catalog component waiting in the chat like the person would,
 * with trusted clicks and typing, and says plainly what is missing when it cannot.
 */
import { askChoice, askConfirmation, askForm } from "../../src/chat/ui";
import { mockAdapter, renderChat, text, toolCall } from "../../src/testing";
import { describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { test } from "@webmcp-agents/core/testing";
import { until } from "@webmcp-agents/core/testing";

const send = async (input: HTMLElement | null, message: string) => userEvent.type(input!, `${message}{Enter}`);

/**
 * The adapter, with what each call answered (its `tool-result`'s `structuredContent`) recorded by call id.
 * `mockAdapter` plays all of a run's steps in one `run()` (one request per run), so the answer is read from the stream.
 */
function tracked(steps: Parameters<typeof mockAdapter>[0]) {
  const adapter = mockAdapter(steps);
  const results = new Map<string, unknown>();
  const play = adapter.run.getMockImplementation()!;
  adapter.run.mockImplementation(async function* (req) {
    for await (const part of play(req)) {
      if (part.type === "tool-result") results.set(part.id, part.output.structuredContent);
      yield part;
    }
  });
  /** The result the model got for call `id`, once it has it. */
  const resultOf = async (id: string): Promise<unknown> => {
    await until(() => results.has(id), 3000, `${id}'s answer`);
    return results.get(id);
  };
  return Object.assign(adapter, { resultOf });
}

describe("user.answer", () => {
  test("picks an ask_choice option and submits it", async ({ user }) => {
    const adapter = tracked([
      toolCall(
        "ask_choice",
        {
          question: "Which shipping?",
          options: [
            { id: "standard", label: "Standard" },
            { id: "express", label: "Express" },
          ],
        },
        { id: "c1" },
      ),
      text("Express it is."),
    ]);
    const chat = await renderChat({ adapter, props: { ui: [askChoice] } });
    await send(chat.part("input"), "Ship it");
    await user.answer("ask_choice", "express");
    expect(await adapter.resultOf("c1")).toEqual({ outcome: "accept", value: "express" });
  });

  test("confirms (true) or declines (false) an ask_confirmation", async ({ user }) => {
    const adapter = tracked([toolCall("ask_confirmation", { question: "Place the order?" }, { id: "k1" }), text("Kept.")]);
    const chat = await renderChat({ adapter, props: { ui: [askConfirmation] } });
    await send(chat.part("input"), "Order");
    await user.answer("ask_confirmation", false);
    expect(await adapter.resultOf("k1")).toEqual({ outcome: "decline" });
  });

  test("fills an ask_form by field name and submits it", async ({ user }) => {
    const adapter = tracked([
      toolCall(
        "ask_form",
        {
          title: "Delivery",
          fields: [
            { name: "name", label: "Name", type: "text", required: true },
            { name: "gift", label: "Gift wrap", type: "boolean" },
          ],
        },
        { id: "f1" },
      ),
      text("Thanks."),
    ]);
    const chat = await renderChat({ adapter, props: { ui: [askForm] } });
    await send(chat.part("input"), "Deliver");
    await user.answer("ask_form", { name: "Ada", gift: true });
    expect(await adapter.resultOf("f1")).toEqual({ outcome: "accept", values: { name: "Ada", gift: true } });
  });

  test("says what is missing when nothing waits, or the value is not there", async ({ user }) => {
    const adapter = tracked([
      toolCall("ask_choice", { question: "Which?", options: [{ id: "a", label: "A" }] }, { id: "c2" }),
      text("Done."),
    ]);
    const chat = await renderChat({ adapter, props: { ui: [askChoice] } });
    await expect(user.answer("ask_choice", "a")).rejects.toThrow(/no "ask_choice" waits for an answer in the chat/);
    await send(chat.part("input"), "Pick");
    await expect(user.answer("ask_choice", "zzz")).rejects.toThrow(/it has no option "zzz"/);
    await user.answer("ask_choice", "a");
    expect(await adapter.resultOf("c2")).toEqual({ outcome: "accept", value: "a" });
  });
});
