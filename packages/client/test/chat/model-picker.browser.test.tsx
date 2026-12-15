import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import type { AdapterStatus, AgentAdapter, ModelChoice } from "@webmcp-agents/core/internal";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
/** The picker's trigger: a React Aria Select button (its list opens in a popover). */
const trigger = () => q<HTMLButtonElement>('[data-wa-part="modelSelect"]');
/** The open list's options, wherever the popover is portaled. */
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const meta = () => q('[data-wa-part="modelMeta"]')?.textContent;

/** An adapter that offers two models and reports a status we control. */
function pickerAdapter(initial: AdapterStatus) {
  let status = initial;
  const listeners = new Set<() => void>();
  let models: ModelChoice[] = [
    {
      id: "small",
      label: "Small",
      brief: "Fastest. Good at short tool calls.",
      bytes: 585e6,
      cached: true,
      recommended: true,
      selected: true,
    },
    { id: "big", label: "Big", brief: "Better reasoning.", bytes: 1.4e9, cached: false },
  ];
  const adapter: AgentAdapter & { set(s: AdapterStatus): void; selectModel: ReturnType<typeof vi.fn> } = {
    id: "local",
    label: "On-device",
    status: () => status,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    prepare: async () => {},
    models: () => models,
    selectModel: vi.fn(async (id: string) => {
      models = models.map((m) => ({ ...m, selected: m.id === id }));
      status = id === "big" ? { state: "needs-download", bytes: 1.4e9 } : { state: "ready" };
      for (const l of listeners) l();
    }),
    set(s) {
      status = s;
      for (const l of listeners) l();
    },
    async *run() {
      yield { type: "finish", reason: "stop" };
    },
  };
  return adapter;
}

describe("<AgentChat> model picker", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("lists the adapter's models with their brief and switches on change", async () => {
    const adapter = pickerAdapter({ state: "ready" });
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    expect(trigger()).not.toBeNull();
    expect(trigger()!.textContent).toContain("Small (recommended) · on this device");
    expect(meta()).toBe("Fastest. Good at short tool calls. · 585 MB, on this device");
    // the brief is the picker's description
    const metaId = q('[data-wa-part="modelMeta"]')!.id;
    expect(metaId).not.toBe("");
    expect(trigger()!.getAttribute("aria-describedby")).toContain(metaId);

    await userEvent.click(trigger()!);
    await until(() => options().length === 2, 2000, "the list");
    expect(options().map((o) => o.textContent)).toEqual(["Small (recommended) · on this device", "Big"]);
    await userEvent.click(options()[1]!);
    expect(adapter.selectModel).toHaveBeenCalledWith("big");
    await until(() => meta() === "Better reasoning. · 1.4 GB download", 2000, "brief of the new model");
    // the new model is not on the device: the consent card appears with its size
    expect(q('[data-wa-part="downloadCard"]')?.textContent).toContain("Downloads 1.4 GB once.");
  });

  it("shows a cached model loading from disk as a load, with the picker disabled meanwhile", async () => {
    const adapter = pickerAdapter({ state: "loading", progress: 0.4 });
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    expect(q('[data-wa-part="downloadTitle"]')?.textContent).toBe("Loading the model from this device…");
    expect(q('[data-wa-part="downloadMeta"]')?.textContent).toContain("40%");
    expect(trigger()?.disabled).toBe(true);
    expect(q('[data-wa-part="status"]')?.textContent).toContain("Loading the model… 40%");
    adapter.set({ state: "ready" });
    await until(() => !q('[data-wa-part="downloadCard"]'), 2000, "card gone");
    expect(trigger()?.disabled).toBe(false);
  });
});
