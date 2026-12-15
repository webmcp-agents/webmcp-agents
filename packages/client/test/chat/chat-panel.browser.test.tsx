/**
 * `useChatPanel()` and `<AgentChat launcher={false}>`: the app opens, closes and toggles the chat from its own
 * controls, anywhere on the page, and closing gives focus back to the control that opened it.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { type ChatPanel, useChatPanel } from "../../src/chat/session/chat-panel";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";

const host = () => document.querySelector<HTMLElement>(".wa-chat");

let latest: ChatPanel | undefined;
/** The app's own button, outside the chat. */
function AskButton() {
  const chat = useChatPanel();
  latest = chat;
  return (
    <button type="button" onClick={chat.toggle} aria-expanded={chat.open} disabled={!chat.mounted}>
      Ask the assistant
    </button>
  );
}

const adapter = mockAdapter(async function* () {
  yield { type: "finish", reason: "stop" };
});

describe("useChatPanel()", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
    latest = undefined;
  });

  it("is not mounted, and does nothing, without a chat", async () => {
    const screen = await render(<AskButton />);
    expect(latest).toMatchObject({ mounted: false, open: false });
    latest!.setOpen(true);
    latest!.toggle();
    expect(latest).toMatchObject({ mounted: false, open: false });
    await screen.unmount();
  });

  it("opens and closes a chat without a launcher, and gives focus back to the app's button", async () => {
    const screen = await render(
      <>
        <AskButton />
        <AgentChat llm={adapter} storageKey={false} launcher={false} />
      </>,
    );
    await until(() => !!host(), 2000, "the chat");
    expect(host()!.querySelector("[data-wa-part=launcher]")).toBeNull();
    expect(latest).toMatchObject({ mounted: true, open: false });

    const ask = screen.getByRole("button", { name: "Ask the assistant" });
    await userEvent.click(ask);
    await until(() => latest?.open === true, 2000, "the hook to see it open");
    expect(ask.element().getAttribute("aria-expanded")).toBe("true");
    // the composer takes focus as when the launcher opens it
    await until(() => document.activeElement === host()!.querySelector("textarea"), 2000, "the composer focused");

    await userEvent.keyboard("{Escape}");
    await until(() => latest?.open === false, 2000, "closed");
    expect(document.activeElement).toBe(ask.element());
    await screen.unmount();
  });

  it("follows the chat's own launcher too: setOpen and the launcher drive one state", async () => {
    const screen = await render(
      <>
        <AskButton />
        <AgentChat llm={adapter} storageKey={false} />
      </>,
    );
    await until(() => !!host()?.querySelector("[data-wa-part=launcher]"), 2000, "the launcher");
    const launcher = host()!.querySelector<HTMLButtonElement>("[data-wa-part=launcher]")!;
    await userEvent.click(launcher);
    await until(() => latest?.open === true, 2000, "open from the launcher");
    latest!.setOpen(false);
    await until(() => latest?.open === false && launcher.getAttribute("aria-expanded") === "false", 2000, "closed by the hook");
    // with a launcher, closing focuses it, as Escape does
    expect(document.activeElement).toBe(launcher);
    await screen.unmount();
  });
});
