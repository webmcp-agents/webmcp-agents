/**
 * The DGA preset on a real chat (R-THEME-1, R-THEME-4): the send button's colours at rest, hovered, pressed and
 * disabled, the focus ring, the message box's hover border and focus underline, dark, and a forced light scheme under
 * a dark ancestor.
 */
import { until } from "@webmcp-agents/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { dga } from "../../src/chat/themes/dga";
import type { AgentAdapter } from "@webmcp-agents/core/internal";

const adapter: AgentAdapter = { id: "fake", label: "Fake", async *run() {} };
const q = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const send = () => q<HTMLButtonElement>(".wa-chat__send") as HTMLButtonElement;
const field = () => q<HTMLElement>(".wa-chat__field") as HTMLElement;
const textarea = () => q<HTMLTextAreaElement>(".wa-chat textarea") as HTMLTextAreaElement;
const root = () => q<HTMLElement>(".wa-chat") as HTMLElement;

/** A colour as `#rrggbb`, whatever notation the browser reports it in. */
function hex(color: string): string {
  const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
const bg = (el: Element) => hex(getComputedStyle(el).backgroundColor);
const ink = (el: Element) => hex(getComputedStyle(el).color);
/** A resolved token on the chat's root (`--wa-chat--color-bg`), as `#rrggbb`. */
const token = (name: string) => hex(getComputedStyle(root()).getPropertyValue(name).trim());

/** Waits for a colour to settle: the buttons and fields transition their colours. */
async function settles(read: () => string, expected: string): Promise<void> {
  await until(() => read() === expected, 2000).catch(() => undefined);
  expect(read()).toBe(expected);
}

async function open(props: Partial<Parameters<typeof AgentChat>[0]> = {}): Promise<void> {
  await render(<AgentChat llm={adapter} defaultOpen theme={dga()} {...props} />);
  await until(() => !!textarea() && !!send(), 2000);
}

afterEach(() => document.documentElement.removeAttribute("data-theme"));

describe("the DGA preset in light", () => {
  it("the send button: disabled, at rest, hovered, pressed", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open();

    // nothing to send yet: DGA's disabled look (`aria-disabled`, never `disabled`: UX review M4)
    expect(send().getAttribute("aria-disabled")).toBe("true");
    await settles(() => bg(send()), "#e5e7eb");
    expect(ink(send())).toBe("#9da4ae");

    await userEvent.type(textarea(), "Hi");
    // the pointer that typed rests where Send may now sit: at rest means not hovered
    await userEvent.unhover(send());
    await settles(() => bg(send()), "#1b8354");
    expect(ink(send())).toBe("#ffffff");

    await userEvent.hover(send());
    await settles(() => bg(send()), "#166a45");

    // held down with the keyboard (React Aria's pressed state lasts until the key is released)
    await userEvent.unhover(send());
    send().focus();
    await userEvent.keyboard("{Space>}");
    await settles(() => bg(send()), "#104631");
    await userEvent.keyboard("{/Space}");
  });

  it("keyboard focus: a 2 px #161616 ring outside a 1 px white gap", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open();
    await userEvent.type(textarea(), "Hi");
    for (let i = 0; i < 6 && document.activeElement !== send(); i++) await userEvent.tab();
    expect(document.activeElement).toBe(send());
    await until(() => send().hasAttribute("data-focus-visible"), 2000);
    const style = getComputedStyle(send());
    expect(style.outlineStyle).toBe("solid");
    expect(style.outlineWidth).toBe("2px");
    expect(style.outlineOffset).toBe("1px");
    await settles(() => hex(getComputedStyle(send()).outlineColor), "#161616");
    expect(style.boxShadow).toContain("rgb(255, 255, 255) 0px 0px 0px 1px");
  });

  it("the focused message box has one ring, on its frame: the text box inside draws no outline of its own", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open();
    await userEvent.click(textarea());
    expect(textarea().matches(":focus-visible")).toBe(true);
    expect(getComputedStyle(textarea()).outlineStyle).toBe("none");
    expect(getComputedStyle(field()).boxShadow).not.toBe("none");
  });

  it("the message box: #9da4ae, #384250 hovered, a 2 px #0c111b underline focused, a 4 px box", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open();
    await userEvent.unhover(field());
    await settles(() => hex(getComputedStyle(field()).borderBlockEndColor), "#9da4ae");
    expect(getComputedStyle(field()).borderStartStartRadius).toBe("4px");

    await userEvent.hover(field());
    await settles(() => hex(getComputedStyle(field()).borderBlockStartColor), "#384250");

    await userEvent.click(textarea());
    await until(() => field().hasAttribute("data-focus-within"), 2000);
    await until(() => getComputedStyle(field()).boxShadow.includes("rgb(12, 17, 27)"), 2000).catch(() => undefined);
    expect(getComputedStyle(field()).boxShadow).toContain("rgb(12, 17, 27) 0px -2px 0px 0px inset");
  });

  it("shape and type: 40 px Send, IBM Plex Sans Arabic at 14 px on a 20 px line", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open();
    expect(send().getBoundingClientRect().height).toBe(40);
    const style = getComputedStyle(root());
    expect(style.fontFamily.startsWith('"IBM Plex Sans Arabic", "IBM Plex Sans"')).toBe(true);
    expect(style.fontSize).toBe("14px");
    expect(style.lineHeight).toBe("20px");
  });

  it("font: false keeps the chat's own font", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    await open({ theme: dga({ font: false }) });
    expect(getComputedStyle(root()).fontFamily).not.toContain("IBM Plex Sans Arabic");
    expect(token("--wa-chat--color-accent")).toBe("#1b8354");
  });
});

describe("the DGA preset in dark", () => {
  it("uses DGA's dark surfaces, text, borders and a white ring; the primary stays #1b8354", async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    await open();
    expect(token("--wa-chat--color-bg")).toBe("#0c111b");
    expect(token("--wa-chat--color-fg")).toBe("#ffffff");
    expect(token("--wa-chat--color-line")).toBe("#6c727e");
    expect(token("--wa-chat--color-focus-ring")).toBe("#ffffff");
    expect(getComputedStyle(root()).colorScheme).toBe("dark");

    await userEvent.type(textarea(), "Hi");
    await settles(() => bg(send()), "#1b8354");
    await userEvent.hover(field());
    await settles(() => hex(getComputedStyle(field()).borderBlockStartColor), "#e5e7eb");
  });

  it('colorScheme="light" under a dark ancestor uses the light values', async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    await open({ colorScheme: "light" });
    expect(root().dataset.theme).toBe("light");
    expect(getComputedStyle(root()).colorScheme).toBe("light");
    expect(token("--wa-chat--color-bg")).toBe("#ffffff");
    expect(token("--wa-chat--color-fg")).toBe("#161616");
    expect(token("--wa-chat--color-focus-ring")).toBe("#161616");
  });
});
