import { installAgentVisuals } from "@webmcp-agents/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { createServerAdapter } from "../../src/chat/adapter/server";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { ar } from "../../src/chat/locales/ar";
import { MessageList } from "../../src/chat/components/MessageList";
import { ToolCallCard } from "../../src/chat/components/ToolCallCard";
import { act } from "react";
import { flushSync } from "react-dom";
import type { AdapterStatus, AgentAdapter } from "@webmcp-agents/core/internal";
import { cleanupFixtures, echoForm, modelContext, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";
import { mockChatServer } from "@webmcp-agents/server/testing";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);

describe("<AgentChat>", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("opens, streams a reply, and closes back to the launcher", async () => {
    // The typing indicator shows only until the first text: the reply waits for the test to have seen it (a fixed
    // delay let a slow CI runner's `userEvent.type` round trip outlast it).
    let seen!: () => void;
    const typingSeen = new Promise<void>((r) => (seen = r));
    const adapter = mockAdapter(async function* () {
      await typingSeen;
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Hello " };
      await sleep(20);
      yield { type: "text-delta", messageId: "a1", delta: "there." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} storageKey={false} />);
    expect(host().hasAttribute("data-web-agents-ui")).toBe(true);

    const launcher = q<HTMLButtonElement>("[data-wa-part=launcher]")!;
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(launcher);
    expect(launcher.getAttribute("aria-expanded")).toBe("true");
    const input = q<HTMLTextAreaElement>("textarea")!;
    expect(document.activeElement).toBe(input);
    expect(q('[role="log"]') ?? q("[data-wa-part=empty]")).not.toBeNull();

    await userEvent.type(input, "Hi{Enter}");
    await until(() => !!q("[data-wa-part=working]"), 3000, "typing indicator");
    seen();
    expect(q('[data-role="user"] [data-wa-part=bubble]')?.textContent).toBe("Hi");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Hello there.", 2000, "streamed text");
    expect(q('[role="log"]')).not.toBeNull();

    await userEvent.keyboard("{Escape}");
    expect(q("[data-wa-part=panel]")!.hidden).toBe(true);
    expect(document.activeElement).toBe(launcher);
    await screen.unmount();
  });

  it("shows a sub-agent's answer once: in its nested run, not again as the card's result", async () => {
    const answer = "Opened order 1014. It arrives Tuesday.";
    const screen = await render(
      <ToolCallCard
        part={{
          type: "tool",
          id: "d1",
          name: "delegate_to_orders",
          input: { task: "Open my last order" },
          state: "done",
          output: { content: [{ type: "text", text: answer }] },
          agent: {
            id: "orders",
            messages: [
              { id: "u", role: "user", parts: [{ type: "text", text: "Open my last order" }] },
              { id: "a", role: "assistant", parts: [{ type: "text", text: answer }] },
            ],
          },
        }}
      />,
    );
    const card = screen.container.querySelector(".wa-chat__tool")!;
    expect(card.textContent?.split(answer).length).toBe(2); // exactly once
    expect(card.querySelector(".wa-chat__tool-result")).toBeNull();
  });

  it("leaves out a reply that only repeats a sub-agent's answer, and keeps one that adds to it", async () => {
    const answer = "Opened order 1014.\n- Total: $344";
    const delegate = (id: string) => ({
      type: "tool" as const,
      id,
      name: "delegate_to_orders",
      input: { task: "Open my last order" },
      state: "done" as const,
      output: { content: [{ type: "text" as const, text: answer }] },
      agent: { id: "orders", messages: [{ id: `${id}a`, role: "assistant" as const, parts: [{ type: "text" as const, text: answer }] }] },
    });
    const screen = await render(
      <MessageList
        thinking={false}
        messages={[
          { id: "m1", role: "assistant", parts: [delegate("d1"), { type: "text", text: "Opened order 1014.   - Total: $344" }] },
          { id: "m2", role: "assistant", parts: [delegate("d2"), { type: "text", text: "It is waiting for your click on Reorder." }] },
        ]}
      />,
    );
    const top = (id: string) => [...screen.container.querySelectorAll(`[data-role="assistant"]`)][id === "m1" ? 0 : 1]!;
    expect(top("m1").querySelectorAll(":scope > [data-wa-part=messageBody] > [data-wa-part=bubble]")).toHaveLength(0);
    expect(top("m2").querySelector(":scope > [data-wa-part=messageBody] > [data-wa-part=bubble]")?.textContent).toContain(
      "waiting for your click",
    );
  });

  it("comes back open after a page load when it was open, and closed when it was closed", async () => {
    const adapter = mockAdapter(async function* () {
      yield { type: "finish", reason: "stop" };
    });
    const key = uniqueName("chat");
    const first = await render(<AgentChat llm={adapter} storageKey={key} />);
    await userEvent.click(q<HTMLButtonElement>("[data-wa-part=launcher]")!);
    expect(sessionStorage.getItem(`${key}:open`)).toBe("1");
    await first.unmount(); // what a page load does to it

    await render(<AgentChat llm={adapter} storageKey={key} />);
    await until(() => q("[data-wa-part=launcher]")?.getAttribute("aria-expanded") === "true", 2000, "the chat to reopen");
    await userEvent.keyboard("{Escape}");
    expect(sessionStorage.getItem(`${key}:open`)).toBe("0");
  });

  it("shows a tool card running → waiting for the person → done, from a real paused form", async () => {
    const visuals = installAgentVisuals({ yieldToUser: false });
    const name = uniqueName("confirm_echo");
    const form = echoForm(name, { autosubmit: false });
    await sleep(20);
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name, input: { word: "yes" } };
      const output = await req.callTool({ id: "c1", name, input: { word: "yes" } });
      yield { type: "tool-result", id: "c1", output };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go{Enter}");

    await until(() => q(".wa-chat__tool")?.dataset.status === "awaiting", 5000, "awaiting card");
    expect(q(".wa-chat__confirm")?.textContent).toContain('Click "Send it" to confirm');
    await until(() => !!form.querySelector("[data-tool-submit-active]"), 3000, "paused submit");
    await userEvent.click(form.querySelector("button")!);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 3000, "done card");
    expect(q(".wa-chat__tool-result")?.textContent).toBe("ok: yes");
    await screen.unmount();
    visuals.destroy();
  });

  it("Stop aborts the run and cancels the open card", async () => {
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name: "slow", input: {} };
      await new Promise((r) => req.signal.addEventListener("abort", r));
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go{Enter}");
    await until(() => !!q(".wa-chat__tool"), 2000, "running card");
    await userEvent.click(q('[aria-label="Stop"]')!);
    expect(adapter.lastSignal?.aborted).toBe(true);
    await until(() => q(".wa-chat__tool")?.dataset.status === "cancelled", 5000, "cancelled card");
    expect(q('[aria-label="Send"]')).not.toBeNull();
    await screen.unmount();
  });

  it("a reply stopped with Stop says so until the next turn (UX review M12)", async () => {
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Looking" };
      await new Promise((r) => req.signal.addEventListener("abort", r));
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go{Enter}");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Looking", 2000, "the reply");
    await userEvent.click(q('[aria-label="Stop"]')!);
    await until(() => q('[data-wa-part="cutShort"][data-reason="stopped"]')?.textContent === "Stopped", 2000, "the note");
    expect(q('[data-role="assistant"]')!.hasAttribute("data-interrupted")).toBe(false);
    await screen.unmount();
  });

  it("Stop pressed before the run starts never starts it", async () => {
    let started = false;
    const adapter = mockAdapter(async function* () {
      started = true;
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go");
    // send and Stop in one task: the run starts once the page's tools settle (~150 ms), which a slow runner's
    // `userEvent.type("{Enter}")` round trip can outlast, so the run would already be over
    flushSync(() => q<HTMLFormElement>(".wa-chat__composer")!.requestSubmit());
    q<HTMLButtonElement>('[aria-label="Stop"]')!.click();
    await sleep(300);
    expect(started).toBe(false);
    expect(q('[aria-label="Send"]')).not.toBeNull();
    await screen.unmount();
  });

  it("an unavailable adapter explains itself and can't send", async () => {
    const adapter: AgentAdapter = {
      id: "off",
      label: "Off",
      status: () => ({ state: "unavailable", reason: "Chat isn't configured on this site." }),
      run: async function* () {},
    };
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    expect(q("[data-wa-part=status]")?.textContent).toBe("Chat isn't configured on this site.");
    expect(q<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    expect(q("textarea")!.getAttribute("aria-disabled")).toBe("true");
    await screen.unmount();
  });

  it("errors offer a retry that runs again", async () => {
    let runs = 0;
    const adapter = mockAdapter(async function* () {
      runs++;
      if (runs === 1) {
        yield { type: "error", error: "You're sending messages too fast. Try again in a minute.", code: "rate_limited" };
        return;
      }
      yield { type: "message-start", messageId: "a2" };
      yield { type: "text-delta", messageId: "a2", delta: "Second time lucky." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go{Enter}");
    await until(() => !!q('[role="alert"]'), 5000, "error");
    expect(q('[role="alert"]')?.textContent).toContain("too fast");
    await userEvent.click(q('[role="alert"] button')!);
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Second time lucky.", 5000, "retried reply");
    expect(host().querySelectorAll('[data-role="user"]')).toHaveLength(1);
    await screen.unmount();
  });

  it("an Arabic chat shows its own text for a model error's code, and the server's detail line under it (D18)", async () => {
    const stream = (errorText: string) =>
      new Response(`data: ${JSON.stringify({ type: "error", errorText })}\n\ndata: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    let detail = true;
    const adapter = createServerAdapter({
      // the status GET says the chat is on; each POST fails as a development (then production) server words a 401
      fetch: async (_url, init) =>
        init?.method !== "POST"
          ? Response.json({ enabled: true })
          : stream(
              `Error [provider_auth]: The AI provider rejected the server's API key, so the assistant can't answer right now.${detail ? "\n401 Invalid API Key" : ""}`,
            ),
    });
    const screen = await render(<AgentChat llm={adapter} messages={ar} locale="ar" defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "مرحبا{Enter}");
    await until(() => !!q('[role="alert"]'), 5000, "error");
    expect(q('[role="alert"]')?.dataset.state).toBe("provider_auth");
    expect(q("[data-wa-part=errorText]")?.textContent).toBe(ar.errors.provider_auth);
    expect(q("[data-wa-part=errorDetail]")?.textContent).toBe("401 Invalid API Key");
    // a production server sends no detail: no line for it
    detail = false;
    await userEvent.click(q('[role="alert"] button')!);
    await until(() => !!q('[role="alert"]') && !q("[data-wa-part=errorDetail]"), 5000, "error without detail");
    expect(q("[data-wa-part=errorText]")?.textContent).toBe(ar.errors.provider_auth);
    await screen.unmount();
  });

  it("switches adapters (persisted) and walks a download: consent → progress → cancel → ready", async () => {
    localStorage.removeItem("web-agents:chat:adapter");
    // the page's agent server, offering one model named "Cloud"
    const release = mockChatServer({ steps: [], models: ["Cloud"] }).provide();
    let status: AdapterStatus = { state: "needs-download", bytes: 1_440_000_000, note: "Already on this device." };
    const listeners = new Set<() => void>();
    const set = (s: AdapterStatus) => {
      status = s;
      for (const l of listeners) l();
    };
    let lastSignal: AbortSignal | undefined;
    const local: AgentAdapter = {
      id: "local",
      label: "On-device",
      status: () => status,
      subscribe: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      async prepare(signal) {
        lastSignal = signal;
        set({ state: "downloading", progress: 0.25 });
      },
      run: async function* () {
        yield { type: "finish", reason: "stop" };
      },
    };
    const screen = await render(<AgentChat model="Cloud" llm={local} defaultOpen storageKey={false} />);
    // React Aria radios: each option is a <label> holding a native radio input
    const options = () => [...host().querySelectorAll<HTMLElement>("[data-wa-part=adapterOption]")];
    const radios = () => options().map((o) => o.querySelector<HTMLInputElement>('input[type="radio"]')!);
    expect(options().map((o) => o.textContent)).toEqual(["Cloud", "On-device"]);
    expect(radios()[0]!.checked).toBe(true);
    expect(q("[data-wa-part=downloadCard]")).toBeNull();

    await userEvent.click(options()[1]!);
    expect(localStorage.getItem("web-agents:chat:adapter")).toBe("local");
    expect(q("[data-wa-part=downloadCard]")?.textContent).toContain(
      "Downloads 1.4 GB once. Nothing you type leaves your browser. Already on this device.",
    );
    expect(q<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    expect(q("textarea")!.getAttribute("aria-disabled")).toBe("true");

    await userEvent.click([...host().querySelectorAll("button")].find((b) => b.textContent === "Download")!);
    const bar = q('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(q("[data-wa-part=downloadMeta]")?.textContent).toBe("25% · 360 MB of 1.4 GB");

    await userEvent.click([...host().querySelectorAll("button")].find((b) => b.textContent === "Cancel")!);
    expect(lastSignal?.aborted).toBe(true);

    act(() => set({ state: "ready" }));
    await until(() => !q("[data-wa-part=downloadCard]"), 5000, "card gone");
    expect(q<HTMLTextAreaElement>("textarea")!.readOnly).toBe(false);
    await screen.unmount();

    // the choice survives a remount
    const again = await render(<AgentChat model="Cloud" llm={local} defaultOpen storageKey={false} />);
    expect(radios()[1]!.checked).toBe(true);
    await again.unmount();
    release();
  });

  it("Restore with applySnapshot rehydrates the checkpoint and skips tool.revert", async () => {
    const { defineWebTool, registerWebTool } = await import("@webmcp-agents/core");
    const order: string[] = [];
    const applied: unknown[] = [];
    const id = uniqueName("bump");
    const unregister = registerWebTool(
      defineWebTool({
        id,
        description: "Bumps a counter.",
        execute: () => {
          order.push("run");
          return "ok";
        },
        revert: () => {
          order.push("revert");
        },
      }),
    );
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name: id, input: {} };
      const output = await req.callTool({ id: "c1", name: id, input: {} });
      yield { type: "tool-result", id: "c1", output };
      yield { type: "text-delta", messageId: "a1", delta: "Done." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(
      <AgentChat
        llm={adapter}
        defaultOpen
        storageKey={false}
        getSnapshot={() => ({ n: 1 })}
        applySnapshot={(s) => {
          applied.push(s.app);
        }}
      />,
    );
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "bump it{Enter}");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Done.", 5000, "reply");
    expect(order).toEqual(["run"]);

    await userEvent.click(q('[aria-label^="Restore to before: "]')!);
    await userEvent.click(q('[aria-label="Remove this turn and everything after"]')!);
    await until(() => q<HTMLTextAreaElement>("textarea")!.value === "bump it", 3000, "text restored");
    expect(q('[data-role="user"]')).toBeNull();
    // snapshot-first: revert is not called when applySnapshot is set
    expect(order).toEqual(["run"]);
    expect(applied).toEqual([{ n: 1 }]);
    expect(q("[data-wa-part=restored]")?.textContent).toMatch(/Restored/);
    unregister();
    await screen.unmount();
  });

  it("Restore without applySnapshot runs tool.revert newest-first", async () => {
    const { defineWebTool, registerWebTool } = await import("@webmcp-agents/core");
    const order: string[] = [];
    const id = uniqueName("bump_revert");
    const unregister = registerWebTool(
      defineWebTool({
        id,
        description: "Bumps a counter.",
        execute: () => {
          order.push("run");
          return "ok";
        },
        revert: () => {
          order.push("revert");
        },
      }),
    );
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name: id, input: {} };
      const output = await req.callTool({ id: "c1", name: id, input: {} });
      yield { type: "tool-result", id: "c1", output };
      yield { type: "text-delta", messageId: "a1", delta: "Done." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "bump it{Enter}");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Done.", 5000, "reply");
    // the chip sits beside the bubble, never on its words
    const surface = q('[data-role="user"] [data-slot=bubble-content]')!.getBoundingClientRect();
    const chip = q('[aria-label^="Restore to before: "]')!.getBoundingClientRect();
    expect(chip.right).toBeLessThanOrEqual(surface.left);
    await userEvent.click(q('[aria-label^="Restore to before: "]')!);
    await userEvent.click(q('[aria-label="Remove this turn and everything after"]')!);
    await until(() => !q('[data-role="user"]'), 3000, "thread cleared");
    // the thread truncates at once; the text comes back once the page is restored
    await until(() => q<HTMLTextAreaElement>("textarea")!.value === "bump it", 3000, "text restored");
    expect(order).toEqual(["run", "revert"]);
    unregister();
    await screen.unmount();
  });

  it("Restore still truncates when the tool has no revert", async () => {
    const { defineWebTool, registerWebTool } = await import("@webmcp-agents/core");
    const id = uniqueName("readonly_tool");
    const unregister = registerWebTool(
      defineWebTool({
        id,
        description: "Reads something.",
        readOnly: true,
        execute: () => "ok",
      }),
    );
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name: id, input: {} };
      const output = await req.callTool({ id: "c1", name: id, input: {} });
      yield { type: "tool-result", id: "c1", output };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "look{Enter}");
    await until(() => !!q(".wa-chat__tool") && q(".wa-chat__tool")!.dataset.status === "done", 5000, "tool done");
    await userEvent.click(q('[aria-label^="Restore to before: "]')!);
    await userEvent.click(q('[aria-label="Remove this turn and everything after"]')!);
    await until(() => q<HTMLTextAreaElement>("textarea")!.value === "look", 3000, "text restored");
    expect(q('[data-role="user"]')).toBeNull();
    unregister();
    await screen.unmount();
  });

  it("offers restore only once the run has ended, as a chip beside the bubble", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const adapter = mockAdapter(async function* () {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Working on it" };
      await gate;
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "show black hoodies on sale in size M{Enter}");
    await until(() => !!q('[data-role="assistant"]'), 2000, "streaming reply");
    expect(q('[aria-label^="Restore to before: "]')).toBeNull();
    release();
    await until(() => !!q('[aria-label^="Restore to before: "]'), 2000, "restore after the run");
    const bubble = q('[data-role="user"] [data-slot=bubble-content]')!.getBoundingClientRect();
    const chip = q('[aria-label^="Restore to before: "]')!.getBoundingClientRect();
    // beside the bubble, level with its middle, and covering none of it: the bubble's padding stays even
    expect(Math.abs(chip.top + chip.height / 2 - (bubble.top + bubble.height / 2))).toBeLessThanOrEqual(1);
    expect(Math.round(bubble.left - chip.right)).toBe(4);
    const pad = getComputedStyle(q('[data-role="user"] [data-slot=bubble-content]')!);
    expect(pad.paddingBottom).toBe(pad.paddingTop);
    // with a mouse: hidden until its message is hovered
    if (matchMedia("(hover: hover)").matches) {
      const ask = q('[aria-label^="Restore to before: "]')!;
      await userEvent.hover(q('[data-role="assistant"]')!);
      await until(() => getComputedStyle(ask).opacity === "0", 2000, "hidden off the message");
      await userEvent.hover(q('[data-role="user"] [data-wa-part=bubble]')!);
      await until(() => getComputedStyle(ask).opacity === "1", 2000, "shown on hover");
    }
    await screen.unmount();
  });

  it("never offers a restore before a confirmed (destructive) call, only after it", async () => {
    const { defineWebTool, registerWebTool } = await import("@webmcp-agents/core");
    const id = uniqueName("delete_all");
    const unregister = registerWebTool(
      defineWebTool({ id, description: "Deletes everything.", destructive: true, execute: () => "deleted" }),
    );
    let runs = 0;
    const adapter = mockAdapter(async function* (req) {
      const n = ++runs;
      yield { type: "message-start", messageId: `a${n}` };
      if (n === 1) {
        yield { type: "tool-call", messageId: "a1", id: "c1", name: id, input: {} };
        const output = await req.callTool({ id: "c1", name: id, input: {} });
        yield { type: "tool-result", id: "c1", output };
      }
      yield { type: "text-delta", messageId: `a${n}`, delta: `Reply ${n}.` };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "delete it{Enter}");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Reply 1.", 5000, "reply 1");
    expect(q('[aria-label^="Restore to before: "]')).toBeNull();

    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "thanks{Enter}");
    await until(() => host().querySelectorAll('[data-role="assistant"]').length === 2, 5000, "reply 2");
    const restores = host().querySelectorAll('[aria-label^="Restore to before: "]');
    expect([...restores].map((b) => b.getAttribute("aria-label"))).toEqual(["Restore to before: thanks"]);
    unregister();
    await screen.unmount();
  });

  it("Restore keeps a half-written draft, and a message sent mid-restore stays in the composer", async () => {
    let release!: () => void;
    const adapter = mockAdapter(async function* () {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "Done." };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(
      <AgentChat
        llm={adapter}
        defaultOpen
        storageKey={false}
        applySnapshot={() =>
          new Promise<void>((r) => {
            release = r;
          })
        }
      />,
    );
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "first{Enter}");
    await until(() => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent === "Done.", 5000, "reply");
    await userEvent.click(q('[aria-label^="Restore to before: "]')!);
    await userEvent.click(q('[aria-label="Remove this turn and everything after"]')!);
    // the thread truncates at once; the page is still being restored
    await until(() => !q('[data-role="user"]'), 3000, "thread cleared");
    await until(() => !!release, 3000, "applySnapshot called");
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "second{Enter}");
    expect(q('[data-role="user"]')).toBeNull(); // not sent while restoring
    expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("second");
    release();
    await until(() => q<HTMLTextAreaElement>("textarea")!.value === "first\n\nsecond", 3000, "draft merged");
    await screen.unmount();
  });

  it("docks beside the page on a wide screen, resizes from the keyboard, and gives the room back on close", async () => {
    await page.viewport(1200, 800);
    localStorage.removeItem("web-agents:chat:width");
    const root = document.documentElement;
    try {
      const adapter = mockAdapter(async function* () {
        yield { type: "finish", reason: "stop" };
      });
      const screen = await render(<AgentChat llm={adapter} storageKey={false} />);
      expect(root.dataset.waChatDock).toBeUndefined();

      await userEvent.click(q<HTMLButtonElement>("[data-wa-part=launcher]")!);
      expect(host().dataset.layout).toBe("docked");
      expect(root.dataset.waChatDock).toBe("right");
      expect(root.style.getPropertyValue("--wa-chat-inset-right")).toBe("380px");
      const panel = q("[data-wa-part=panel]")!;
      await until(() => Math.round(panel.getBoundingClientRect().right) === 1200, 5000, "panel at the right edge");
      expect(Math.round(panel.getBoundingClientRect().width)).toBe(380);
      expect(getComputedStyle(document.body).marginRight).toBe("380px");

      const handle = q('[role="separator"]')!;
      handle.focus();
      await userEvent.keyboard("{ArrowLeft}{Shift>}{ArrowLeft}{/Shift}");
      expect(handle.getAttribute("aria-valuenow")).toBe(String(380 + 16 + 64));
      expect(root.style.getPropertyValue("--wa-chat-inset-right")).toBe("460px");
      expect(localStorage.getItem("web-agents:chat:width")).toBe("460");
      await userEvent.keyboard("{Home}");
      expect(handle.getAttribute("aria-valuenow")).toBe("320");

      await userEvent.keyboard("{Escape}");
      expect(root.dataset.waChatDock).toBeUndefined();
      expect(root.style.getPropertyValue("--wa-chat-inset-right")).toBe("");
      await screen.unmount();
    } finally {
      localStorage.removeItem("web-agents:chat:width");
      await page.viewport(414, 896);
    }
  });

  it("on a phone, tells other fixed UI how far up the composer reaches while the sheet is open", async () => {
    const root = document.documentElement;
    const adapter = mockAdapter(async function* () {
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} storageKey={false} />);
    expect(root.style.getPropertyValue("--wa-chat-inset-bottom")).toBe("");
    await userEvent.click(q<HTMLButtonElement>("[data-wa-part=launcher]")!);
    const composer = q(".wa-chat__composer")!;
    await until(
      () =>
        root.style.getPropertyValue("--wa-chat-inset-bottom") ===
        `${Math.round(window.innerHeight - composer.getBoundingClientRect().top)}px`,
      3000,
      "the inset matches the composer's top",
    );
    expect(Number.parseInt(root.style.getPropertyValue("--wa-chat-inset-bottom"), 10)).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    await until(() => root.style.getPropertyValue("--wa-chat-inset-bottom") === "", 3000, "the inset is given back");
    await screen.unmount();
  });
});
