import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import type { AgentAdapter } from "@webmcp-agents/core/internal";
import { cleanupFixtures, modelContext } from "@webmcp-agents/core/testing";
import { mockChatServer } from "@webmcp-agents/server/testing";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const options = () => [...host().querySelectorAll<HTMLElement>('[data-wa-part="adapterOption"]')];
const radios = () => options().map((o) => o.querySelector<HTMLInputElement>('input[type="radio"]')!);

function adapter(id: string, label: string, off?: string): AgentAdapter {
  return {
    id,
    label,
    status: () => (off ? { state: "unavailable", reason: off } : { state: "ready" }),
    run: async function* () {
      yield { type: "finish", reason: "stop" };
    },
  };
}

/** The page's agent server, in memory, offering `models`; released after each test. */
let release: (() => void) | undefined;
const serve = (...models: string[]) => {
  release = mockChatServer({ steps: [], models }).provide();
};

describe("<AgentChat> adapter switcher", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    release?.();
    release = undefined;
    cleanupFixtures();
    sessionStorage.clear();
    localStorage.removeItem("web-agents:chat:adapter");
  });

  it("is one radio group with one tab stop", async () => {
    serve("a", "b");
    const screen = await render(<AgentChat model={["a", "b"]} llm={adapter("c", "Other")} defaultOpen storageKey={false} />);
    const group = host().querySelector('[data-wa-part="adapterSwitcher"]')!;
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(group.getAttribute("aria-label")).toBeTruthy();
    expect(radios()[0]!.checked).toBe(true);
    radios()[0]!.focus();
    await userEvent.keyboard("{Tab}");
    expect(radios()).not.toContain(document.activeElement);
    await screen.unmount();
  });

  it("moves with the arrow keys in the reading direction (right to left in Arabic)", async () => {
    serve("a");
    const screen = await render(<AgentChat model="a" llm={adapter("b", "On-device")} defaultOpen storageKey={false} locale="ar" />);
    expect(host().getAttribute("dir")).toBe("rtl");
    radios()[0]!.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(radios()[1]!.checked).toBe(true);
    expect(localStorage.getItem("web-agents:chat:adapter")).toBe("b");
    await userEvent.keyboard("{ArrowRight}");
    expect(radios()[0]!.checked).toBe(true);
    await screen.unmount();
  });

  it("says in words why an adapter is off, and does not switch to it", async () => {
    serve("a");
    const screen = await render(
      <AgentChat model="a" llm={adapter("b", "On-device", "This browser can't run models.")} defaultOpen storageKey={false} />,
    );
    expect(options()[1]!.getAttribute("data-state")).toBe("off");
    expect(host().textContent).toContain("This browser can't run models.");
    await userEvent.click(options()[1]!, { force: true });
    expect(radios()[0]!.checked).toBe(true);
    await screen.unmount();
  });
});
