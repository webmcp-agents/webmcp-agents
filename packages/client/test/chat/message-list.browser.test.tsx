import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { MessageList } from "../../src/chat/components/MessageList";
import type { ChatComponents } from "../../src/chat/customize/types";
import type { AgentMessage } from "@webmcp-agents/core/internal";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";

const lorem = "A long line of words that wraps over a few lines in a narrow chat panel, so the log fills up quickly.";
const thread = (n: number): AgentMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    role: i % 2 ? ("assistant" as const) : ("user" as const),
    parts: [{ type: "text" as const, text: `${i}. ${lorem}` }],
  }));

/** The list in a 300 px box, so it scrolls; inside a `.wa-chat` root, where the chat's utilities apply. */
function List(props: ComponentProps<typeof MessageList>) {
  return (
    <div className="wa-chat" style={{ height: 300, display: "flex", flexDirection: "column" }}>
      <MessageList {...props} />
    </div>
  );
}

const log = (root: ParentNode) => root.querySelector<HTMLElement>('[role="log"]')!;
const jump = (root: ParentNode) => root.querySelector<HTMLElement>('[data-wa-part="jumpToLatest"]');
const atBottom = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 2;

describe("<MessageList>", () => {
  beforeAll(() => modelContext());
  afterEach(() => cleanupFixtures());

  it("tells the person's messages from the assistant's to a screen reader", async () => {
    const screen = await render(<List messages={thread(2)} thinking={false} />);
    const [mine, theirs] = [...screen.container.querySelectorAll('[data-wa-part="message"]')];
    expect(mine!.textContent).toMatch(/^You said/);
    expect(theirs!.textContent).toMatch(/^Assistant said/);
    // model text takes the direction of its own first strong letter
    expect(theirs!.querySelector("p")?.getAttribute("dir")).toBe("auto");
  });

  it("spaces the thread in three steps: rows of one reply together, the reply near them, turns apart", async () => {
    const tool = (id: string) => ({ type: "tool" as const, id, name: "add_to_cart", input: {}, state: "done" as const });
    const messages: AgentMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "Add it." }] },
      // one model step per message: two tool steps, then the words
      { id: "a1", role: "assistant", parts: [tool("c1")] },
      { id: "a2", role: "assistant", parts: [tool("c2"), { type: "text", text: "Added." }] },
      { id: "u2", role: "user", parts: [{ type: "text", text: "Thanks." }] },
    ];
    const screen = await render(
      <div className="wa-chat" style={{ height: 600, display: "flex", flexDirection: "column" }}>
        <MessageList messages={messages} thinking={false} />
      </div>,
    );
    const box = (sel: string, i = 0) => screen.container.querySelectorAll<HTMLElement>(sel)[i]!.getBoundingClientRect();
    const rows = '[data-wa-part="toolCard"]';
    const bubbles = '[data-wa-part="bubble"]';
    const turn = box(rows, 0).top - box(bubbles, 0).bottom;
    const rowToRow = box(rows, 1).top - box(rows, 0).bottom;
    const rowToWords = box(bubbles, 1).top - box(rows, 1).bottom;
    const nextTurn = box(bubbles, 2).top - box(bubbles, 1).bottom;
    expect([rowToRow, rowToWords, turn, nextTurn].map(Math.round)).toEqual([4, 8, 14, 14]);
    // a finished call's tick says it: no "Done" beside it
    expect(getComputedStyle(screen.container.querySelector('[data-wa-part="toolState"]')!).display).toBe("none");
  });

  it("sticks to the bottom while the person is there, as messages arrive", async () => {
    const screen = await render(<List messages={thread(12)} thinking={false} />);
    const el = log(screen.container);
    expect(el.scrollHeight).toBeGreaterThan(el.clientHeight);
    expect(atBottom(el)).toBe(true);
    await screen.rerender(<List messages={thread(14)} thinking />);
    expect(atBottom(el)).toBe(true);
    expect(screen.container.querySelector('[data-wa-part="working"]')?.getAttribute("role")).toBe("status");
    expect(jump(screen.container)).toBeNull();
  });

  it("offers a jump back once scrolled away and something new arrives; jumping scrolls and focuses the log", async () => {
    const screen = await render(<List messages={thread(12)} thinking={false} />);
    const el = log(screen.container);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("scroll"));
    await screen.rerender(<List messages={thread(13)} thinking={false} />);
    // stays where the person is reading
    expect(el.scrollTop).toBe(0);
    await until(() => !!jump(screen.container), 2000, "the jump button");
    // something arrived while scrolled up: it says so (UX review M6)
    expect(jump(screen.container)!.textContent?.trim()).toBe("New messages");
    await userEvent.click(jump(screen.container)!);
    expect(atBottom(el)).toBe(true);
    // focus goes to the log, not to <body>, when the button goes away (UX review M4)
    expect(document.activeElement).toBe(el);
    await until(() => !jump(screen.container), 2000, "the button gone");
  });

  it("offers the jump when more than a screen from the end, even with nothing new", async () => {
    const screen = await render(<List messages={thread(16)} thinking={false} />);
    const el = log(screen.container);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("scroll"));
    await until(() => !!jump(screen.container), 2000, "the jump button");
    expect(jump(screen.container)!.textContent?.trim()).toBe("Jump to latest");
  });
});

/** Slots of the test below, at module scope (a component made during render remounts every time). */
const components: Partial<ChatComponents> = {
  Working: ({ partProps, label }) => (
    <p {...partProps} role="status" data-custom="working">
      {label}
    </p>
  ),
  JumpButton: ({ partProps, visible, label }) => (
    <span {...partProps} data-custom="jump" data-visible={String(visible)}>
      {label}
    </span>
  ),
};

describe("<AgentChat> message list slots", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("replaces the working indicator and the jump button through components (design D8)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const adapter = mockAdapter(async function* () {
      await gate;
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Done." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} components={components} />);
    const host = document.querySelector<HTMLElement>(".wa-chat")!;
    await userEvent.type(host.querySelector("textarea")!, "Hi{Enter}");
    await until(() => !!host.querySelector('[data-custom="working"]'), 3000, "custom working indicator");
    const working = host.querySelector('[data-custom="working"]')!;
    expect(working.getAttribute("data-wa-part")).toBe("working");
    expect(working.textContent).toBeTruthy();
    // a custom jump button is always rendered and told whether to show
    expect(host.querySelector('[data-custom="jump"]')?.getAttribute("data-visible")).toBe("false");
    expect(host.querySelector('[data-custom="jump"]')?.getAttribute("data-wa-part")).toBe("jumpToLatest");
    release();
    await until(() => !host.querySelector('[data-custom="working"]'), 3000, "indicator gone");
    await screen.unmount();
  });
});
