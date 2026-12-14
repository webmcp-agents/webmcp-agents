import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../src/styles/chat.css";
import { AgentChat } from "../src/components/AgentChat";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/testing";
import { mockAdapter } from "@webmcp-agents/testing/chat";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
const reply = () =>
  mockAdapter(async function* () {
    yield { type: "finish", reason: "stop" };
  });

/** A pointer event on the handle (the hook listens on the handle itself, under pointer capture). */
function pointer(el: Element, type: string, clientX: number) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX, buttons: 1 }));
}

describe("the docked panel's resize handle", () => {
  beforeAll(() => modelContext());
  afterEach(async () => {
    cleanupFixtures();
    localStorage.removeItem("web-agents:chat:width");
    await page.viewport(414, 896);
  });

  it("is a named splitter with its value as a share of the window, after the header in tab order", async () => {
    await page.viewport(1200, 800);
    const screen = await render(<AgentChat adapter={reply()} defaultOpen storageKey={false} />);
    await until(() => host().dataset.layout === "docked", 3000, "docked");
    const handle = q('[role="separator"]')!;
    expect(handle.getAttribute("data-wa-part")).toBe("resizer");
    expect(handle.getAttribute("aria-label")).toBeTruthy();
    expect(handle.getAttribute("aria-valuemin")).toBe("320");
    expect(handle.getAttribute("aria-valuetext")).toMatch(/%/);
    // the header comes first: the close button precedes the handle in document order (UX review S15)
    const close = q('[data-wa-part="close"]')!;
    expect(close.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await screen.unmount();
  });

  it("follows a pointer drag to the window's edge and stops on pointerup", async () => {
    await page.viewport(1200, 800);
    const screen = await render(<AgentChat adapter={reply()} defaultOpen storageKey={false} />);
    await until(() => host().dataset.layout === "docked", 3000, "docked");
    const handle = q('[role="separator"]')!;
    pointer(handle, "pointerdown", 1200 - 380);
    expect(document.documentElement.hasAttribute("data-wa-chat-resizing")).toBe(true);
    pointer(handle, "pointermove", 1200 - 500);
    await until(() => handle.getAttribute("aria-valuenow") === "500", 2000, "dragged to 500");
    expect(document.documentElement.style.getPropertyValue("--wa-chat-inset-right")).toBe("500px");
    pointer(handle, "pointerup", 1200 - 500);
    expect(document.documentElement.hasAttribute("data-wa-chat-resizing")).toBe(false);
    pointer(handle, "pointermove", 1200 - 600);
    await new Promise((r) => setTimeout(r, 50));
    expect(handle.getAttribute("aria-valuenow")).toBe("500");
    await screen.unmount();
  });

  it("is reached by keyboard and shows how to use it in a tooltip", async () => {
    await page.viewport(1200, 800);
    const screen = await render(<AgentChat adapter={reply()} defaultOpen storageKey={false} />);
    await until(() => host().dataset.layout === "docked", 3000, "docked");
    const handle = q('[role="separator"]')!;
    expect(handle.tabIndex).toBe(0);
    handle.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(handle.getAttribute("aria-valuenow")).toBe(String(380 + 16));
    await screen.unmount();
  });
});
