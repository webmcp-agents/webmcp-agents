/**
 * Server tools in the chat (D11, D12): a run with one call of each kind labels each row with where it ran and draws no
 * cursor for the server's; a `confirm: true` server call waits on the card's own Confirm, which only the person's
 * trusted click answers. (R-ORIGIN-1, R-STOOL-6, R-HITL-7)
 */
import { defineWebTool, installAgentVisuals, registerWebTool } from "@webmcp-agents/core";
import { fixture, modelContext, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";
import { afterEach, beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import type { ToolOutput } from "@webmcp-agents/core/internal";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
const rows = () => [...host().querySelectorAll<HTMLElement>(".wa-chat__tool")];

describe("server tools in the chat", () => {
  let visuals: ReturnType<typeof installAgentVisuals> | undefined;
  beforeAll(() => modelContext());
  afterEach(() => {
    visuals?.destroy();
    visuals = undefined;
    sessionStorage.clear();
  });

  test("one server call and one page call: each row says where it ran; the server's draws no cursor", async () => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const page = uniqueName("open_product");
    fixture('<button type="button">Open product</button>');
    const starts: string[] = [];
    const unregister = registerWebTool(
      defineWebTool({ id: page, title: "Open product", description: "Open the product.", execute: () => "Opened the tee." }),
    );
    const offEvents = (await import("@webmcp-agents/core")).onAgentEvent((e) => e.type === "start" && starts.push(e.tool));
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      // the server ran check_stock inside its response: its call and its { display } come in the stream
      yield { type: "tool-call", messageId: "a1", id: "s1", name: "check_stock", input: { slug: "tee" }, runsOn: "server" };
      yield { type: "tool-result", id: "s1", output: { content: [{ type: "text", text: "12 in stock" }] }, sealed: "v1.k.i.d" };
      yield { type: "tool-call", messageId: "a1", id: "p1", name: page, input: {} };
      const output = await req.callTool({ id: "p1", name: page, input: {} });
      yield { type: "tool-result", id: "p1", output };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "open the tee{Enter}");
    await until(() => rows().length === 2 && rows().every((r) => r.dataset.status === "done"), 5000, "both rows done");
    const [server, onPage] = rows();
    expect(server!.dataset.runsOn).toBe("server");
    expect(server!.querySelector('[data-wa-part="toolPlace"]')?.textContent).toBe("server ✓ 12 in stock");
    expect(onPage!.dataset.runsOn).toBe("page");
    // a page call's row keeps its v0.6.0 parts (R-CHAT-10): "page" is its data attribute
    expect(onPage!.querySelector('[data-wa-part="toolPlace"]')).toBeNull();
    // the cursor ran for the page call only
    expect(starts).toEqual([page]);
    offEvents();
    unregister();
    await screen.unmount();
  });

  test("Confirm on a server call: a script's click does nothing, the person's click answers it once", async () => {
    let answer: ToolOutput | undefined;
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      const call = {
        id: "r1",
        name: "refund_order",
        input: { orderId: "1042" },
        runsOn: "server" as const,
        serverConfirm: true as const,
        sealedInput: "v1.a.b.c",
      };
      yield { type: "tool-call", messageId: "a1", ...call };
      answer = await req.callTool(call);
      yield { type: "tool-result", id: "r1", output: answer };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "refund it{Enter}");
    await until(() => !!q('[data-wa-part="toolConfirm"]'), 5000, "the card's Confirm");
    const confirm = q<HTMLButtonElement>('[data-wa-part="toolConfirm"]')!;
    const decline = q<HTMLButtonElement>('[data-wa-part="toolDecline"]')!;
    expect(confirm.tagName).toBe("BUTTON");
    expect(q('[data-wa-part="toolPromptText"]')?.textContent).toMatch(/on the server/);
    // a script's click, and a dispatched one, answer nothing
    confirm.click();
    decline.click();
    confirm.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    expect(answer).toBeUndefined();
    expect(rows()[0]!.dataset.status).toBe("awaiting-answer");
    // the person's own click
    await userEvent.click(confirm);
    await until(() => answer !== undefined, 3000, "the answer");
    expect(answer).toEqual({ content: [{ type: "text", text: "The user confirmed." }], structuredContent: { outcome: "accept" } });
    expect(q('[data-wa-part="toolConfirm"]')).toBeNull();
    await screen.unmount();
  });
});
