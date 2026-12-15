import { CONFIRM_ATTR, DECLINE_ATTR } from "../confirm";
import { UI_HOST_ATTR } from "../user-yield";
import { until } from "./helpers/wait";

/**
 * The person at the page, as trusted input. The agent cursor yields to the person and a confirmation goes on only for
 * them: both look at `isTrusted`, which only real input (here, Playwright through `vitest/browser`) has.
 */

/** Where an action lands: an element, or something with an `element()` (a `vitest/browser` locator). */
export type UserTarget = Element | { element(): Element };

/** Trusted input in a browser-mode test. The `user` fixture is one. */
export interface FakeUser {
  /**
   * Click the control a confirmation waits on: the element the cursor parked on (`[data-agent-active]`), or the button
   * or link named `name`. Throws a sentence when nothing is waiting.
   */
  confirm(name?: string): Promise<void>;
  /**
   * Click the chat's Confirm for the parked call of `tool` (its id): the button inside library UI that carries
   * `data-web-agents-confirm="<tool>"`, as `<AgentChat>`'s card, a custom `ToolCard` or the registry block renders it.
   * Waits up to 2 s for the card to show it, then throws a sentence. A trusted click, so the call continues.
   */
  confirmInChat(tool: string): Promise<void>;
  /** The same for Decline (`data-web-agents-decline="<tool>"`): the call answers `Error [cancelled]` and does not run. */
  declineInChat(tool: string): Promise<void>;
  /**
   * Answer the catalog component `component` (its id, e.g. `"ask_choice"`) that waits in the chat, as the person
   * would, with trusted input. `value`:
   *
   * - a string naming one of its answer controls (`data-answer`): `"accept"` / `"decline"` on `ask_confirmation`,
   *   `"decline"` on `ask_form` (Not now), an item id of a selectable `show_list`, an action id of `show_card`;
   * - `true` / `false`: accept / decline;
   * - an option id, or a list of ids (`ask_choice`): checks those options, then submits;
   * - a record (`ask_form`): fills each field by name (text typed, a yes/no field set, a choice selected), then submits.
   *
   * Waits up to 2 s for the component; throws a sentence when none waits or the value names nothing in it.
   */
  answer(component: string, value?: unknown): Promise<void>;
  /** Move on: a trusted click away from every control (the top-left corner), which cancels a waiting confirmation. */
  moveOn(): Promise<void>;
  /** Scroll the page with the mouse wheel (default 200 px down). */
  scroll(deltaY?: number): Promise<void>;
  /** Click `target`. */
  click(target: UserTarget): Promise<void>;
  /** Type `text` into `target`, key by key (`{Enter}` presses Enter). */
  type(target: UserTarget, text: string): Promise<void>;
  /**
   * Select `text` on the page, as the person would before quoting it: the first place it appears in a text node
   * (inside `within` when given; library UI is skipped), scrolled into view, then a trusted key press so the chat
   * sees the selection settle. Unless `offer` is `false`, waits up to 2 s for the chat's Quote button
   * (`data-wa-part="quoteButton"`). Throws a sentence when the text is not on the page or no button shows.
   */
  select(text: string, options?: SelectOptions): Promise<void>;
}

/** Options of {@link FakeUser.select}. */
export interface SelectOptions {
  /** Look for the text only inside this element. Default: the whole document. */
  within?: Element;
  /** Wait for the chat to offer the Quote button. Default `true`; `false` for a selection the chat must refuse. */
  offer?: boolean;
}

type BrowserContext = typeof import("vitest/browser");

const elementOf = (target: UserTarget): Element => (target instanceof Element ? target : target.element());

/** The accessible name of a button or link, near enough: aria-label, else its text. */
const nameOf = (el: Element): string => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();

/** The chat's visible control carrying `attr` for `tool`, inside library UI (where core accepts it). */
const chatControl = (attr: string, tool: string): Element | undefined =>
  [...document.querySelectorAll(`[${UI_HOST_ATTR}] [${attr}]`)].find(
    (el) => el.getAttribute(attr) === tool && (el.checkVisibility?.() ?? !!el.getClientRects()[0]),
  );

/** The newest catalog component `id` waiting for the person, inside library UI. */
const waitingComponent = (id: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(`[${UI_HOST_ATTR}] [data-wa-part="uiComponent"][data-state="waiting"]`)]
    .filter((el) => el.dataset.component === id)
    .at(-1);

/** The first text node under `root` (outside library UI) holding `text`, and where in it. */
function findText(root: Node, text: string): { node: Text; offset: number } | undefined {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(`[${UI_HOST_ATTR}]`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const offset = (n.nodeValue ?? "").indexOf(text);
    if (offset >= 0) return { node: n as Text, offset };
  }
  return undefined;
}

/** Build a {@link FakeUser} on `vitest/browser`'s `userEvent`. Browser mode only. */
export async function fakeUser(): Promise<FakeUser> {
  let context: BrowserContext;
  try {
    context = await import("vitest/browser");
  } catch (err) {
    throw new Error('The user fixture needs browser mode: name the file *.browser.test.* (webAgentsProject("browser")).', { cause: err });
  }
  const { userEvent } = context;
  const answerInChat = async (attr: string, tool: string, helper: string): Promise<void> => {
    let el: Element | undefined;
    try {
      await until(
        () => {
          el = chatControl(attr, tool);
          return !!el;
        },
        { timeout: 2000 },
      );
    } catch {
      throw new Error(
        `user.${helper}("${tool}"): the chat shows no ${attr === CONFIRM_ATTR ? "Confirm" : "Decline"} for "${tool}" ` +
          "(no visible button with that marker inside library UI). Is the chat open, and is the call parked on its confirmation?",
      );
    }
    await userEvent.click(el as Element);
  };
  return {
    async answer(component, value = true) {
      let box: HTMLElement | undefined;
      try {
        await until(
          () => {
            box = waitingComponent(component);
            return !!box;
          },
          { timeout: 2000 },
        );
      } catch {
        throw new Error(
          `user.answer("${component}"): no "${component}" waits for an answer in the chat. Is the chat open, is "${component}" in its ui catalog, and did the agent call it?`,
        );
      }
      const root = box as HTMLElement;
      const control = (answer: string) =>
        [...root.querySelectorAll<HTMLElement>("[data-answer]")].find(
          (el) => el.dataset.answer === answer && !(el as HTMLButtonElement).disabled,
        );
      // 1. a control that answers by itself
      const direct =
        typeof value === "string" ? control(value) : typeof value === "boolean" ? control(value ? "accept" : "decline") : undefined;
      if (direct) return userEvent.click(direct);
      // 2. options or fields, then Submit
      const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!submit) {
        throw new Error(`user.answer("${component}", ${JSON.stringify(value)}): nothing in "${component}" answers that value.`);
      }
      if (typeof value === "string" || Array.isArray(value)) {
        for (const id of typeof value === "string" ? [value] : value) {
          const option = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]')].find(
            (i) => i.value === String(id),
          );
          if (!option) throw new Error(`user.answer("${component}"): it has no option "${String(id)}".`);
          // the label: React Aria's radios and checkboxes keep their input visually hidden (clipped), out of hit testing
          if (!option.checked) await userEvent.click(option.closest("label") ?? option);
        }
      } else if (value && typeof value === "object") {
        for (const [name, v] of Object.entries(value as Record<string, unknown>)) {
          const field = [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input[name], select[name]")].find(
            (f) => f.name === name,
          );
          if (!field) throw new Error(`user.answer("${component}"): it has no field "${name}".`);
          if (field instanceof HTMLSelectElement) await userEvent.selectOptions(field, String(v));
          else if (field.type === "checkbox") {
            if (field.checked !== (v === true)) await userEvent.click(field.closest("label") ?? field);
          } else {
            await userEvent.clear(field);
            if (v !== null && v !== undefined && v !== "") await userEvent.type(field, String(v));
          }
        }
      }
      await userEvent.click(submit);
    },
    confirmInChat: (tool) => answerInChat(CONFIRM_ATTR, tool, "confirmInChat"),
    declineInChat: (tool) => answerInChat(DECLINE_ATTR, tool, "declineInChat"),
    async confirm(name) {
      const controls = [...document.querySelectorAll("button, a[href], [role=button], input[type=submit]")];
      const el = name
        ? (controls.find((c) => nameOf(c) === name) ?? controls.find((c) => nameOf(c).startsWith(name)))
        : document.querySelector("[data-agent-active]");
      if (!el) {
        throw new Error(
          name
            ? `user.confirm("${name}"): no button or link named "${name}" is on the page.`
            : "user.confirm(): no control is waiting for the person (nothing has [data-agent-active]).",
        );
      }
      await userEvent.click(el);
    },
    async moveOn() {
      // a spot that is no control: a pointerdown there is the person moving on
      const spot = document.createElement("div");
      spot.setAttribute("aria-hidden", "true");
      spot.style.cssText = "position:fixed;left:0;top:0;width:8px;height:8px;z-index:2147483647";
      document.body.append(spot);
      try {
        await userEvent.click(spot);
      } finally {
        spot.remove();
      }
    },
    async scroll(deltaY = 200) {
      await userEvent.wheel(document.body, { delta: { y: deltaY } });
    },
    async click(target) {
      await userEvent.click(elementOf(target));
    },
    async type(target, text) {
      await userEvent.type(elementOf(target), text);
    },
    async select(text, { within, offer = true } = {}) {
      if (!text) throw new Error("user.select(): give the text to select.");
      const found = findText(within ?? document.body, text);
      if (!found) {
        throw new Error(
          `user.select("${text}"): that text is not on the page${within ? " inside the given element" : ""} ` +
            "(it must sit in one text node, outside library UI).",
        );
      }
      found.node.parentElement?.scrollIntoView({ block: "center" });
      document.getSelection()?.setBaseAndExtent(found.node, found.offset, found.node, found.offset + text.length);
      // a trusted key press: the chat reads a selection once a key or the pointer lets go
      await userEvent.keyboard("{Shift}");
      if (!offer) return;
      try {
        await until(() => !!document.querySelector(`[${UI_HOST_ATTR}] [data-wa-part="quoteButton"]`), { timeout: 2000 });
      } catch {
        throw new Error(
          `user.select("${text}"): the chat offered no Quote button. Is \`textSelection\` on and the chat open, and is ` +
            "the text outside a sensitive field, library UI and [data-agent-no-quote]? Pass { offer: false } to select without waiting.",
        );
      }
    },
  };
}
