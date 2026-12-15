import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { Reasoning } from "../../src/chat/components/Reasoning";
import { ChatProvider, type ChatContextValue } from "../../src/chat/customize/context";
import { en } from "../../src/chat/customize/en";
import { createTranslator } from "../../src/chat/customize/translate";
import type { ChatComponents } from "../../src/chat/customize/types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chat = (components: Partial<ChatComponents> = {}): ChatContextValue => ({
  t: createTranslator({}, "en"),
  messages: en,
  locale: "en",
  dir: "ltr",
  classNames: {},
  styles: {},
  components,
  unstyled: false,
});
const q = (root: Element, partName: string) => root.querySelector<HTMLElement>(`[data-wa-part="${partName}"]`);

describe("the thoughts row (R-CHAT-12, design D16)", () => {
  it("shows nothing when a reply carries no thoughts", async () => {
    const screen = await render(<Reasoning text="" streaming={false} />);
    expect(screen.container.innerHTML).toBe("");
  });

  it("before the first words, is a plain Thinking line with nothing to open", async () => {
    const screen = await render(<Reasoning text="" streaming />);
    const row = q(screen.container, "reasoning")!;
    expect(row.dataset.state).toBe("thinking");
    expect(q(row, "reasoningTitle")?.textContent).toBe("Thinking");
    expect(row.querySelector("button")).toBeNull();
  });

  it("while streaming, reads Thinking and stays closed until opened; once done, says how long it thought", async () => {
    const screen = await render(<Reasoning text="Let me check" streaming />);
    const trigger = () => q(screen.container, "reasoningTrigger")!;
    expect(q(screen.container, "reasoningTitle")?.textContent).toBe("Thinking");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    await sleep(1100);
    await screen.rerender(<Reasoning text="Let me check the cart first." streaming />);
    await screen.rerender(<Reasoning text="Let me check the cart first." streaming={false} />);
    await until(() => q(screen.container, "reasoningTitle")?.textContent === "Thought for 1 second", 2000, "the duration");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const text = q(screen.container, "reasoningText")!;
    expect(text.textContent).toBe("Let me check the cart first.");
    // thoughts are never read aloud by the log's live region
    expect(text.getAttribute("aria-live")).toBe("off");
  });

  it("restored (never seen streaming), is titled Show reasoning and opens to the full text", async () => {
    const screen = await render(<Reasoning text={"First.\n\nSecond."} streaming={false} />);
    const trigger = q(screen.container, "reasoningTrigger")!;
    expect(q(screen.container, "reasoningTitle")?.textContent).toBe("Show reasoning");
    await userEvent.click(trigger);
    expect(q(screen.container, "reasoningTitle")?.textContent).toBe("Hide reasoning");
    expect([...screen.container.querySelectorAll('[data-wa-part="text"]')].map((p) => p.textContent)).toEqual(["First.", "Second."]);
  });

  it("the app's own Reasoning still wins, with text, streaming and durationMs", async () => {
    const seen: { text: string; streaming: boolean; durationMs?: number }[] = [];
    // biome-ignore lint/correctness/noComponentHookFactories: a test's own part, passed as a prop
    const Mine: ChatComponents["Reasoning"] = ({ partProps, text, streaming, durationMs }) => {
      seen.push({ text, streaming, durationMs });
      return (
        <div {...partProps} className="mine">
          {text}
        </div>
      );
    };
    const screen = await render(
      <ChatProvider value={chat({ Reasoning: Mine })}>
        <Reasoning text="Hmm" streaming />
      </ChatProvider>,
    );
    await screen.rerender(
      <ChatProvider value={chat({ Reasoning: Mine })}>
        <Reasoning text="Hmm, yes." streaming={false} />
      </ChatProvider>,
    );
    expect(screen.container.querySelector(".mine")?.getAttribute("data-wa-part")).toBe("reasoning");
    expect(q(screen.container, "reasoningTrigger")).toBeNull();
    expect(seen[0]).toEqual({ text: "Hmm", streaming: true, durationMs: undefined });
    expect(seen.at(-1)?.streaming).toBe(false);
    expect(typeof seen.at(-1)?.durationMs).toBe("number");
  });
});

describe("a thought streamed by the adapter (reasoning-start / -delta, then the finished thought)", () => {
  it("shows Thinking from its start, before the first words, then how long it thought", async () => {
    let release!: () => void;
    const words = new Promise<void>((r) => {
      release = r;
    });
    const adapter = mockAdapter(async function* () {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "reasoning-start", messageId: "a1", id: "r1" };
      await words;
      yield { type: "reasoning-delta", messageId: "a1", id: "r1", delta: "Check the cart " };
      await sleep(600);
      yield { type: "reasoning-delta", messageId: "a1", id: "r1", delta: "first." };
      yield {
        type: "reasoning",
        messageId: "a1",
        id: "r1",
        text: "Check the cart first.",
        providerMetadata: { anthropic: { signature: "sig" } },
      };
      yield { type: "text-delta", messageId: "a1", delta: "Your cart is empty." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(screen.container.ownerDocument.querySelector("textarea")!, "what is in my cart?{Enter}");
    const root = screen.container.ownerDocument.body;

    // the thought has started and has no words yet: a plain Thinking line
    await until(() => q(root, "reasoning")?.dataset.state === "thinking", 3000, "the Thinking line");
    expect(q(root, "reasoningTitle")?.textContent).toBe("Thinking");
    expect(q(root, "reasoningTrigger")).toBeNull();
    await sleep(500);
    release();

    // words arrive: still thinking, now a closed disclosure
    await until(() => q(root, "reasoningTrigger") !== null, 3000, "the thought's words");
    expect(q(root, "reasoningTitle")?.textContent).toBe("Thinking");
    expect(q(root, "reasoningTrigger")?.getAttribute("aria-expanded")).toBe("false");

    // the thought ended and the reply followed: one row, timed from its start (about 1.1 s; its words alone took
    // 0.6 s, which would read "Thought for a moment")
    await until(() => q(root, "reasoning")?.dataset.state === "done", 3000, "the thought to end");
    expect(root.querySelectorAll('[data-wa-part="reasoning"]')).toHaveLength(1);
    expect(q(root, "reasoningTitle")?.textContent).toMatch(/^Thought for [12] seconds?$/);
    await userEvent.click(q(root, "reasoningTrigger")!);
    expect(q(root, "reasoningText")?.textContent).toBe("Check the cart first.");
    await screen.unmount();
  });
});
