/**
 * The sentinel test (design §5.4; R-CHAT-1, R-CHAT-4, task 3.9, 3.10): the chat rendered with a catalog whose every
 * entry is `⟦its.path⟧`, driven through every UI state. In each one, no text, aria-label, placeholder or title is
 * anything but a marker (or the person's, the model's, a tool's or an adapter's own words), every element carries
 * `data-wa-part`, and by the end every part name has been rendered.
 */
import { defineWebTool, registerWebTool, waitingForUser } from "@webmcp-agents/core";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import "../../src/chat/styles/chat.css";
import { CHAT_ERROR_CODES } from "@webmcp-agents/core/internal";
import { CHAT_PARTS } from "../../src/chat/customize/parts";
import type { AdapterStatus, AgentAdapter, AgentRunRequest, AgentStreamPart, ModelChoice } from "@webmcp-agents/core/internal";
import { fixture, test, until } from "@webmcp-agents/core/testing";
import { renderChat } from "../../src/testing";

/** A promise the test resolves: lets a scripted run wait for the test to look. */
function gate(): { wait: Promise<void>; open(): void } {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}

/** An adapter whose status, models and runs the test sets. */
function controlled() {
  let status: AdapterStatus = { state: "loading" };
  const listeners = new Set<() => void>();
  let script: (req: AgentRunRequest) => AsyncIterable<AgentStreamPart> = async function* () {};
  const models: ModelChoice[] = [
    { id: "q", label: "Qwen Tiny", brief: "Fast at short calls.", bytes: 4e8, cached: true, recommended: true, selected: true },
    { id: "g", label: "Gemma Small", brief: "Better answers.", bytes: 1.4e9 },
  ];
  const adapter: AgentAdapter = {
    id: "ctl",
    label: "Controlled",
    labelParts: { kind: "on-device" },
    status: () => status,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    prepare: async () => {},
    models: () => models,
    selectModel: async () => {},
    run: (req) => script(req),
  };
  return {
    adapter,
    set(next: AdapterStatus) {
      status = next;
      for (const l of listeners) l();
    },
    play(next: (req: AgentRunRequest) => AsyncIterable<AgentStreamPart>) {
      script = next;
    },
  };
}

/**
 * A server model the page cannot reach (no agent server is served here): the switcher's second choice, off, and the
 * switcher says why under the group (`adapterReasons`).
 */
const OFF_MODEL = "srv-x1";

/** Text that is not the chat's: what the person typed, what the model and the tools answered, adapter data. */
const ALLOW = [
  "Add two mugs",
  "Checking the cart first.",
  /Try [\w_]+/g,
  "Qwen Tiny",
  // the server model's name (the server's data)
  OFF_MODEL,
  "Gemma Small",
  "Fast at short calls.",
  "Better answers.",
  "GPU lost",
  "Not offered here",
  "401 Invalid API Key",
  "Click Pay now.",
  "Add to cart",
  "qty: 2",
  // a tool row's arguments, as indented JSON (design D15)
  '"qty": 2',
  // a failed call's error (the tool's words)
  "Out of stock",
  "Added 2 mugs.",
  "Find order 1014",
  "Order 1014 is on its way.",
  "All done.",
  // a suggestion from the sub-agent's description (the page's words)
  "Finds orders",
  // a confirm-gated tool parked on the page's "Pay now" button: core's prompt, its name, and the suggestion its
  // description ("Pay.") makes (longest first: each is cut out wherever it appears)
  'Click "Pay now" to confirm',
  "Pay now",
  "Pay",
  "Paid.",
  // a skill load the server answered: its stub (the server's words)
  'Loaded the skill "returns-policy".',
  // React Aria's visually hidden close button around an open popover (the model list), worded by React Aria
  "Dismiss",
];

describe("no hard-coded text, in any state", () => {
  beforeAll(async () => {
    await page.viewport(1100, 800); // wide: the panel docks (and shows its resize handle)
    localStorage.clear();
  });
  afterAll(async () => {
    await page.viewport(414, 896);
  });

  // One test walks every UI state in turn (~8 s alone; 70 s to 130 s on a CI runner running the other packages' tests
  // too, hence messages are filled, not typed).
  test("every string comes from the catalog, and every element is a part", { timeout: 120_000 }, async () => {
    const ctl = controlled();
    const helper = defineWebAgent({ id: "helper", description: "Finds orders.", instructions: "Find orders." });
    const agent = defineWebAgent({ id: "shop", instructions: "Shop.", agents: [helper] });
    // the on-device adapter is the selected one; the server model beside it is off
    localStorage.setItem("web-agents:chat:adapter", "ctl");
    const chat = await renderChat({ sentinel: true, props: { model: OFF_MODEL, llm: ctl.adapter, agent } });
    // a confirm-gated tool on a page button: its park offers Confirm and Decline in the card
    fixture('<button type="button">Pay now</button>');
    const offPay = registerWebTool(
      defineWebTool({ id: "pay_now", title: "Pay now", description: "Pay.", requireConfirmation: true, execute: () => "Paid." }),
    );
    const { host } = chat;
    const seen = new Set<string>();
    const states: string[] = [];

    /** One state: no stray text, every element a part. */
    const check = async (state: string) => {
      states.push(state);
      await new Promise((r) => requestAnimationFrame(r));
      try {
        expect(chat).toHaveNoHardcodedText({ allow: ALLOW });
      } catch (err) {
        throw new Error(`in state "${state}": ${(err as Error).message}`);
      }
      // a primitive's own elements (`data-slot`: a trace line, a code block's header) and what React Aria renders inside
      // them (a radio's visually hidden input, a select's hidden native select) sit inside a part
      const inner = (el: Element) => !!el.closest("[data-slot]") && !!el.parentElement?.closest("[data-wa-part]");
      const bare = [host, ...host.querySelectorAll("*")].filter(
        // `template`: React Aria's inert copy of a collection's children (the select's list). An element whose nearest
        // part is the `overlays` layer is React Aria's plumbing around an overlay (its wrapper, focus-scope sentinels,
        // the underlay, the popover's positioner); the overlay's text is still checked, and its parts (`tooltip`,
        // `modelOption`) are counted below
        (el) =>
          !el.hasAttribute("data-wa-part") &&
          !el.closest("svg") &&
          !el.closest("template") &&
          el.parentElement?.closest("[data-wa-part]")?.getAttribute("data-wa-part") !== "overlays" &&
          !inner(el),
      );
      expect(
        bare.map((el) => el.outerHTML.slice(0, 120)),
        `elements without data-wa-part in "${state}"`,
      ).toEqual([]);
      for (const el of [host, ...host.querySelectorAll("[data-wa-part]")]) seen.add(el.getAttribute("data-wa-part")!);
    };
    const part = (name: string) => chat.part(name);
    const waitFor = (what: string, fn: () => boolean) => until(fn, 4000, what);
    // the message in one step, then Enter: typing it key by key made this walk outlast its timeout on CI runners
    const send = async (text: string) => {
      await userEvent.fill(part("input")!, text);
      await userEvent.keyboard("{Enter}");
    };

    // ---------- 1. the adapter getting ready ----------
    await waitFor("connecting", () => part("status") !== null);
    await check("connecting");
    ctl.set({ state: "needs-download", bytes: 1.4e9 });
    await waitFor("needs-download", () => part("downloadCard")?.dataset.state === "needs-download");
    await check("needs-download");
    ctl.set({ state: "downloading", progress: 0.4 });
    await waitFor("downloading", () => part("progress") !== null);
    await check("downloading");
    ctl.set({ state: "loading", progress: 0.5 });
    await waitFor("loading", () => part("downloadCard")?.dataset.state === "loading");
    await check("loading from disk");
    ctl.set({ state: "loading", progress: 1 });
    await check("starting");
    ctl.set({ state: "error", error: "GPU lost" });
    await waitFor("download failed", () => part("downloadCard")?.dataset.state === "error");
    await check("download failed");
    ctl.set({ state: "unavailable", reason: "x", code: "network" });
    await check("unavailable (a code)");
    ctl.set({ state: "unavailable", reason: "Not offered here" });
    await check("unavailable (the adapter's words)");
    ctl.set({ state: "ready" });
    await waitFor("ready: suggestions", () => part("suggestion") !== null);
    await check("empty");
    await userEvent.click(part("modelSelect")!);
    await waitFor("the model list", () => part("modelOption") !== null);
    await check("the model list open");
    await userEvent.keyboard("{Escape}");
    await waitFor("the model list closed", () => part("modelOption") === null);

    // ---------- 2. answering: working, a running tool, a parked tool, a sub-agent ----------
    const look = gate();
    const parked = gate();
    ctl.play(async function* (req) {
      if (req.agent?.id === "helper") {
        yield { type: "message-start", messageId: "h1" };
        yield { type: "text-delta", messageId: "h1", delta: "Order 1014 is on its way." };
        yield { type: "finish", reason: "stop" };
        return;
      }
      yield { type: "message-start", messageId: "a1" };
      yield { type: "reasoning", messageId: "a1", text: "Checking the cart first." };
      await look.wait;
      yield { type: "tool-call", messageId: "a1", id: "t1", name: "add_to_cart", input: { qty: 2 } };
      await parked.wait;
      yield { type: "tool-result", id: "t1", output: { content: [{ type: "text", text: "Added 2 mugs." }] } };
      // a failed call: its row's result is framed as an error (`toolError`)
      yield { type: "tool-call", messageId: "a1", id: "e1", name: "check_stock", input: {} };
      yield { type: "tool-error", id: "e1", error: "Out of stock" };
      yield { type: "tool-call", messageId: "a1", id: "p1", name: "pay_now", input: {} };
      yield { type: "tool-result", id: "p1", output: await req.callTool({ id: "p1", name: "pay_now", input: {} }) };
      yield { type: "tool-call", messageId: "a1", id: "d1", name: "delegate_to_helper", input: { task: "Find order 1014" } };
      const out = await req.callTool({ id: "d1", name: "delegate_to_helper", input: { task: "Find order 1014" } });
      yield { type: "tool-result", id: "d1", output: out };
      // a skill load, answered on the server: the card's name is the catalog's, its input not repeated
      // marked as run on the server, as the server marks it, so the row shows where it ran (`toolPlace`)
      yield { type: "tool-call", messageId: "a1", id: "s1", name: "load_skill", input: { name: "returns-policy" }, runsOn: "server" };
      yield { type: "tool-result", id: "s1", output: { content: [{ type: "text", text: 'Loaded the skill "returns-policy".' }] } };
      yield { type: "text-delta", messageId: "a1", delta: "All done." };
      yield { type: "finish", reason: "stop" };
    });
    await send("Add two mugs");
    await waitFor("working", () => part("working") !== null && part("stop") !== null);
    await check("answering (working)");
    look.open();
    await waitFor("a running card", () => part("toolCard")?.dataset.state === "running");
    await check("a running tool card");
    waitingForUser("add_to_cart", "Click Pay now.");
    await waitFor("a parked card", () => !!host.querySelector('[data-wa-part="toolCard"][data-state="awaiting-confirmation"]'));
    expect(part("announcer")?.textContent).toBe("⟦live.waitingForYou⟧");
    await check("a parked tool card");
    parked.open();
    // ---------- 2b. a call parked on core's confirm gate: Confirm and Decline in the card ----------
    await waitFor("a confirmable card", () => part("toolConfirm") !== null && part("toolDecline") !== null);
    expect(part("announcer")?.textContent).toBe("⟦live.waitingToConfirm⟧");
    expect(part("toolConfirm")?.getAttribute("aria-label")).toBe("⟦tool.confirmLabel⟧");
    expect(part("toolDecline")?.getAttribute("aria-label")).toBe("⟦tool.declineLabel⟧");
    await check("a confirmable parked tool card");
    // Decline, not Confirm: a confirmed action is committed, and no restore control shows before one (`canRestoreTo`),
    // which the restore states below need
    await userEvent.click(part("toolDecline")!);
    await waitFor(
      "the sub-agent's card",
      () => part("subagent") !== null && host.querySelector('[data-wa-part="message"]:last-child') !== null,
    );
    await waitFor("idle", () => part("send") !== null && part("restoreAsk") !== null);
    const names = [...host.querySelectorAll('[data-wa-part="toolName"]')].map((el) => el.textContent);
    expect(names).toContain("⟦tool.skill⟧");
    await check("a sub-agent card, answered; a skill load; restore idle");

    // ---------- 3. restore: idle → confirming → cancelled ----------
    await userEvent.click(part("restoreAsk")!);
    await waitFor("confirming", () => part("restoreConfirm") !== null);
    expect(part("restore")?.dataset.state).toBe("confirming");
    // the question opens under the bubble, away from the pointer: point at it, so its tooltip shows
    await userEvent.hover(part("restoreConfirm")!);
    await waitFor("the confirm button's tooltip", () => part("tooltip") !== null);
    await check("restore confirming");
    await userEvent.click(part("restoreCancel")!);
    await waitFor("restore idle again", () => part("restoreAsk") !== null);

    // ---------- 4. every error code ----------
    const fails: Record<string, (req: AgentRunRequest) => AsyncIterable<AgentStreamPart>> = {
      max_steps: async function* () {
        yield { type: "finish", reason: "max-steps" };
      },
      // biome-ignore lint/correctness/useYield: it fails before its first part
      run_failed: async function* () {
        throw new Error("The provider fell over");
      },
    };
    for (const code of CHAT_ERROR_CODES) {
      ctl.play(
        fails[code] ??
          async function* () {
            yield { type: "error", error: "English the UI never shows", code: code === "unknown" ? undefined : code };
          },
      );
      await send(`Try ${code}`);
      await waitFor(`error ${code}`, () => part("error")?.dataset.state === code);
      expect(part("errorText")?.textContent).toBe(`⟦errors.${code}⟧`);
      expect(!!part("retry")).toBe(code !== "chat_disabled");
      await check(`error ${code}`);
    }
    // a development server's detail: its own words, shown as is under the catalog's text
    ctl.play(async function* () {
      yield { type: "error", error: "English the UI never shows", code: "provider_auth", detail: "401 Invalid API Key" };
    });
    await send("Try provider_auth");
    await waitFor("error with a detail", () => part("errorDetail")?.textContent === "401 Invalid API Key");
    expect(part("errorText")?.textContent).toBe("⟦errors.provider_auth⟧");
    await check("error with the server's detail");

    // a server-only code reads as unknown
    ctl.play(async function* () {
      yield { type: "error", error: "Cross-site requests are not allowed.", code: "forbidden_origin" as never };
    });
    await send("Try forbidden_origin");
    await waitFor("error unknown (server-only)", () => part("errorText")?.textContent === "⟦errors.unknown⟧" && part("send") !== null);
    await check("a server-only code");

    // ---------- 5. scrolled up while a new message arrives: "jump to latest" ----------
    const log = part("messages")!;
    log.scrollTop = 0;
    log.dispatchEvent(new Event("scroll"));
    ctl.play(async function* () {
      yield { type: "message-start", messageId: "a9" };
      yield { type: "text-delta", messageId: "a9", delta: "All done." };
      yield { type: "finish", reason: "stop" };
    });
    await send("Try jump");
    await waitFor("jump to latest", () => part("jumpToLatest") !== null);
    await check("jump to latest");

    // ---------- 6. restore, confirmed: the note, then the empty chat again ----------
    await waitFor("idle after the last run", () => part("send") !== null && chat.parts("restoreAsk").length > 0);
    await userEvent.click(chat.parts("restoreAsk")[0]!);
    await userEvent.click(part("restoreConfirm")!);
    await waitFor("restored", () => part("restored") !== null);
    await check("restored");

    // ---------- every part was rendered at least once ----------
    // the UI catalog's `ui*` parts need `ui` and have their own sentinel test (ui-strings.browser.test.tsx); the `mic*` parts
    // need a `transcriber` (dictation.browser.test.tsx); the `readAloud*` parts need a `speaker` (read-aloud.browser.test.tsx);
    // the `voice*` parts and `cutShort` need a `voice` engine (voice-mode.browser.test.tsx); the `quote*` parts need
    // `textSelection` (text-selection-chat.browser.test.tsx). Each of those files has its own sentinel test.
    const OWN_TEST = ["ui", "mic", "readAloud", "voice", "quote"];
    const expected = CHAT_PARTS.filter((p) => p !== "cutShort" && !OWN_TEST.some((prefix) => p.startsWith(prefix)));
    expect(
      expected.filter((p) => !seen.has(p)),
      `parts never rendered (states: ${states.join(", ")})`,
    ).toEqual([]);
    offPay();
  });
});
