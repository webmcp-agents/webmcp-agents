/**
 * The confirm gate for imperative tools, the counterpart of a declarative form
 * without `toolautosubmit`: a destructive tool's execute waits until the
 * person clicks the tool's element on the page.
 *
 * Only a trusted click counts (keyboard activation of a button is a trusted
 * click too): a script calling `el.click()` must never be able to confirm on
 * the user's behalf. Nothing to click on means no confirmation: the call
 * fails rather than run unconfirmed. The click is swallowed, so the element's own handler
 * doesn't run the action a second time: the tool's execute is the single
 * source of the action. So is the scripted click a press library re-fires
 * when it saw no click arrive (see `REFIRE_MS`).
 *
 * The chat answers the same gate without a function that confirms: its Confirm and Decline buttons carry
 * `CONFIRM_ATTR` / `DECLINE_ATTR` naming the waiting tool, and the gate itself listens for the person's trusted click
 * on such a button inside library UI. Nothing a page script can call or dispatch confirms.
 */
import { emit } from "./events";
import { usable } from "./locate";
import { abortError, WebToolError } from "./result";
import type { WebTool } from "./web-tool";
import { UI_HOST_ATTR } from "./user-yield";
import type { FieldValue } from "./write";

/** On a ModelContextTool: the selector a confirmation click must land in. Survives `{ ...tool }`. */
export const CONFIRM = Symbol.for("web-agents.confirm");
/** On a ModelContextTool: the selector of the element the cursor animates to. Survives `{ ...tool }`. */
export const TARGET = Symbol.for("web-agents.target");
/**
 * On a ModelContextTool made from a WebTool: its `Stage`, which the visuals call to validate a call and find its
 * control and fields before anything moves. In the options of the `execute` that follows: the `Staged` call they
 * got back, so the tool continues it instead of starting over. Survives `{ ...tool }`.
 */
export const STAGE = Symbol.for("web-agents.stage");

/** One parameter the cursor types into a field of the page. */
export interface FieldStep {
  /** The parameter's name. */
  name: string;
  /** The field: a native control, or a custom widget the cursor only visits. */
  field: Element;
  /** The value to write. */
  to: FieldValue;
  /** The tool marks the parameter sensitive: the cursor masks it like a password field. */
  secret?: boolean;
  /** Set by whoever writes it (the cursor, else the tool's own call), so it is written once. */
  done?: boolean;
}

/** One call of a WebTool, validated and located, before it runs. */
export interface Staged {
  /** The validated input. */
  input: unknown;
  /** The control the call acts on: where the cursor clicks or parks. Null: nothing on the page. */
  el: Element | null;
  /** The parameters with a field on the page, in document order. */
  fields: FieldStep[];
  /** The tool waits for the person's click on `el`. */
  confirm: boolean;
  /** What a missing control is described as, in the error. */
  what: string;
  /** Run the tool's `fill` callback, once however often it is called. */
  fill(): Promise<void>;
}

/** Prepares one call of a WebTool. */
export interface Stage {
  /** Validate the arguments (as the agent sent them) and find the control and the fields. Rejects on invalid input. */
  (args: unknown): Promise<Staged>;
  /** Only the control, from arguments that may be missing or invalid: for a run that is animated after the fact. */
  at(args?: unknown): Element | null;
  /** The tool it stages (for a tool registered as a function, the latest definition). */
  tool: WebTool;
  /** Where a call with no particular input would act, for the devtools. */
  inspect(): ToolControls;
}

/** Where a tool acts and types, as the cursor would find it right now (see `inspectTools`). */
export interface ToolControls {
  /**
   * How the control is found: its `target`, a `toolname` marker, its name (`title`, or the id as words), or `call`:
   * a function `target`, so it depends on each call's input and nothing is resolved here.
   */
  by: "target" | "marker" | "name" | "call";
  /** The controls found that way, in document order. One is what a confirm-gated tool needs; none, the tool runs unseen. */
  controls: Element[];
  /** Each parameter of the input schema and the field its value would be typed into (null: not typed). */
  fields: { name: string; field: Element | null }[];
}

/** The stage of every tool registered with `registerWebTool`, by id: a tool registered before the visuals installed has one too. */
export const stages = new Map<string, Stage>();

/** What the page shows (and the `park` event carries) while a tool waits for the user. */
export const confirmPrompt = (el: Element | null, fallback: string): string => `Click "${el?.textContent?.trim() || fallback}" to confirm`;

/**
 * The user can't confirm: nothing to click on. The agent gets the message as an error result.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export class ConfirmationUnavailableError extends Error {
  override name = "ConfirmationUnavailableError";
}

/**
 * How long after a confirming click a scripted click on the same element is swallowed too. Press libraries
 * (React Aria's `usePress`) notice that the click never reached their element and call `el.click()` themselves
 * about 80 ms after the pointerup; with the gate gone, that click would run the element's own action after all
 * (a link navigates, `onPress` fires). 300 ms covers it with room for a busy main thread.
 */
const REFIRE_MS = 300;

/** How long a call waits for the person's click before it gives up with `needs_user`, in ms. */
export const CONFIRM_TIMEOUT_MS = 10_000;

/**
 * How long a call waits, from the start, while library UI shows a Confirm button for it (an open chat's card), in
 * ms: the person may be reading what they are about to approve. Without one shown, `CONFIRM_TIMEOUT_MS` holds.
 */
export const CONFIRM_SHOWN_TIMEOUT_MS = 120_000;

/**
 * On a button inside library UI (`[data-web-agents-ui]`): the id of the waiting tool it confirms. The person's
 * trusted click on it continues the call as a click on the page control does; a script's click, a dispatched event,
 * the marker outside library UI or naming another tool do nothing.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const CONFIRM_ATTR = "data-web-agents-confirm";

/**
 * On a button inside library UI: the id of the waiting tool it declines (`Error [cancelled]`). Same rules as `CONFIRM_ATTR`.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const DECLINE_ATTR = "data-web-agents-decline";

/** A call that starts this soon after a trusted click was started by the person (a button, a chip, the devtools), in ms. */
const USER_CALL_MS = 1000;

/** The gates waiting for the person right now: each gives up when told which call took its place. */
const waiting = new Set<(by: string) => void>();
/** When the person last clicked somewhere other than a waiting control (only tracked while a gate waits). */
let userClickedAt = -Infinity;

/**
 * A call the person starts themself ends every confirmation still waiting: they chose to do something else, and
 * the prompt left behind would ask them to approve what they walked away from. Each waiting call answers
 * `cancelled`, naming `by`. An agent's own next call never does this: it cannot dismiss a confirmation it asked for.
 */
export function supersedeWaiting(by: string): void {
  if (performance.now() - userClickedAt > USER_CALL_MS) return;
  for (const give of [...waiting]) give(by);
}

/** Keep a click from the page: no default action, no handlers. Window capture runs before React's root listeners. */
const swallow = (e: Event): void => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

/** True when a person can click it: on the page, shown and not disabled (see `usable`). */
const clickable = (el: Element): boolean => el.isConnected && usable(el);

/** How often a waiting gate checks that its control is still there to click: CSS can hide one without a mutation. */
const RECHECK_MS = 300;

/**
 * Wheel events closer together than this belong to one gesture. A trackpad keeps firing momentum wheel events for a
 * second or more after the fingers lift: a scroll the person made before the prompt appeared must not dismiss it.
 */
const GESTURE_GAP_MS = 200;

/** How long after a click elsewhere the gate gives up, so a tool call that click starts can supersede it by name. */
const CLICK_SETTLE_MS = 150;

/** Keys that scroll the page when nothing focusable has focus (Space and the arrows on a button or field do not). */
const SCROLL_KEYS = new Set(["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "]);

/** Input inside a library UI (chat, devtools) is the person driving the agent, not walking away from the prompt. */
const fromUi = (e: Event): boolean => e.composedPath().some((n) => n instanceof Element && n.hasAttribute(UI_HOST_ATTR));

/**
 * The confirm or decline marker an event went through: the tool it names, whether it declines (a marker that is both
 * declines), and whether it sits inside library UI, the only place it answers. Read from the composed path, so a chat
 * in a shadow root counts too.
 */
function answerOf(e: Event): { tool: string; decline: boolean; inUi: boolean } | undefined {
  const path = e.composedPath();
  const at = path.findIndex((n) => n instanceof Element && (n.hasAttribute(CONFIRM_ATTR) || n.hasAttribute(DECLINE_ATTR)));
  if (at < 0) return undefined;
  const el = path[at] as Element;
  const decline = el.hasAttribute(DECLINE_ATTR);
  return {
    tool: el.getAttribute(decline ? DECLINE_ATTR : CONFIRM_ATTR) ?? "",
    decline,
    inUi: path.slice(at).some((n) => n instanceof Element && n.hasAttribute(UI_HOST_ATTR)),
  };
}

/** Library UI shows a Confirm button for `tool` that the person can see (an open chat's card; a closed panel has none). */
const shown = (tool: string): boolean =>
  [...document.querySelectorAll(`[${UI_HOST_ATTR}] [${CONFIRM_ATTR}]`)].some(
    (el) => el.getAttribute(CONFIRM_ATTR) === tool && (el.checkVisibility?.({ visibilityProperty: true }) ?? !!el.getClientRects()[0]),
  );

/**
 * Resolve when the user clicks one of the elements `target` finds (a selector, or a resolver returning the
 * elements a click may land in, the one to park on first); reject with an AbortError when `signal` aborts. Fails
 * closed: with nothing clickable on the page (missing, or disabled), or once it goes away while waiting, reject
 * with a ConfirmationUnavailableError rather than run unconfirmed or hang. A resolver may throw its own
 * ConfirmationUnavailableError (several controls match, say): that is the rejection. `what` names the missing
 * element in the error.
 */
export function waitForConfirmation(
  target: string | (() => readonly Element[]),
  signal: AbortSignal,
  toolId: string,
  what = String(target),
): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError(signal));
  let failure: unknown;
  const find = (): readonly Element[] => {
    try {
      failure = undefined;
      return typeof target === "string" ? [...document.querySelectorAll(target)] : target();
    } catch (err) {
      failure = err;
      return [];
    }
  };
  const el = find().find(clickable) ?? null;
  const unavailable = (): unknown =>
    failure ??
    new ConfirmationUnavailableError(
      `"${toolId}" needs the user's confirmation, but there is nothing to confirm on (${what}) on the page right now.`,
    );
  if (!el) return Promise.reject(unavailable());
  return new Promise<void>((resolve, reject) => {
    const settled = new AbortController();
    const check = (): void => {
      giveUp();
      if (find().some(clickable)) return;
      done();
      reject(unavailable());
    };
    const observer = new MutationObserver(check);
    // A media or container query hides a control (a header link folding into a menu) with no mutation to observe.
    const recheck = setInterval(check, RECHECK_MS);
    // The person moved on (another call of theirs, a click elsewhere, a scroll): a prompt left parked gets in their way.
    const leave = (did: string): void => {
      done();
      reject(
        new WebToolError(
          "cancelled",
          `"${toolId}" was waiting for the user's confirmation; the user ${did} instead. Call it again only if they still want it.`,
        ),
      );
    };
    const give = (by: string): void => leave(`ran "${by}"`);
    waiting.add(give);
    // A wheel gesture already under way when the prompt appeared (trackpad momentum) is not an answer to it.
    let coasting = true;
    let gestureEnd: ReturnType<typeof setTimeout> | undefined;
    const coast = (): void => {
      clearTimeout(gestureEnd);
      gestureEnd = setTimeout(() => (coasting = false), GESTURE_GAP_MS);
    };
    coast();
    const moved = (e: Event): void => {
      const at = e.target;
      // A confirm or decline marker is an answer (or, outside library UI, nothing), never walking away.
      if (!e.isTrusted || fromUi(e) || answerOf(e)) return;
      if (e.type === "wheel" && coasting) coast();
      else if (e.type === "pointerdown") {
        if (at instanceof Node && find().some((el) => el.contains(at))) return;
        // Let the click land first: when it starts a tool call (a chip), `supersedeWaiting` names that call instead.
        const later = (): unknown => setTimeout(() => settled.signal.aborted || leave("clicked elsewhere"), CLICK_SETTLE_MS);
        addEventListener("pointerup", later, { once: true, signal: settled.signal });
      }
      // Only keys that scroll the page itself: a key on a focused control (the gate's own button included) is its own.
      else if (
        e.type !== "keydown" ||
        (SCROLL_KEYS.has((e as KeyboardEvent).key) && (at === document.body || at === document.documentElement))
      )
        leave("scrolled the page");
    };
    for (const type of ["wheel", "pointerdown", "touchmove", "keydown"])
      addEventListener(type, moved, { capture: true, passive: true, signal: settled.signal });
    // Nobody is there to confirm: the agent hears so, rather than hold a prompt on the page for ever. While the chat
    // shows the call's Confirm button the person is there, reading: wait longer, `check` asking again on each poll.
    const started = Date.now();
    const giveUp = (): void => {
      const waited = Date.now() - started;
      if (waited >= CONFIRM_TIMEOUT_MS && (waited >= CONFIRM_SHOWN_TIMEOUT_MS || !shown(toolId))) {
        done();
        reject(
          new WebToolError(
            "needs_user",
            `The user did not confirm "${toolId}" within ${Math.round(waited / 1000)} s. Ask them, then call it again.`,
          ),
        );
      }
    };
    const expire = setTimeout(giveUp, CONFIRM_TIMEOUT_MS);
    const done = (): void => {
      waiting.delete(give);
      clearTimeout(expire);
      clearTimeout(gestureEnd);
      observer.disconnect();
      clearInterval(recheck);
      settled.abort();
    };
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
    window.addEventListener(
      "click",
      (e) => {
        const answer = e.isTrusted ? answerOf(e) : undefined;
        if (answer?.inUi) {
          // The chat's Confirm / Decline: never "the person clicked elsewhere", whichever tool it names, so a call that
          // follows is not taken for the person's own. No click reaches the page control: the tool's execute is the
          // action (the cursor shows the press). Naming another tool, it does nothing.
          if (answer.tool !== toolId) return;
          done();
          if (!answer.decline) return resolve();
          return reject(
            new WebToolError(
              "cancelled",
              `"${toolId}" was waiting for the user's confirmation; the user declined. Do not call it again unless they ask.`,
            ),
          );
        }
        const at = e.target;
        const hit = e.isTrusted && at instanceof Element && find().find((el) => clickable(el) && el.contains(at));
        if (!hit) {
          // a call that follows at once is the person's own; a marker outside library UI is neither an answer nor that
          if (e.isTrusted && !answer) userClickedAt = performance.now();
          return;
        }
        swallow(e); // the app's onClick never sees this click
        done();
        resolve();
        // The re-fired click targets the library's own element: the tool's element, or one around or inside it.
        window.addEventListener(
          "click",
          (again) => {
            const at = again.target;
            if (!again.isTrusted && at instanceof Node && (hit.contains(at) || at.contains(hit))) swallow(again);
          },
          { capture: true, signal: AbortSignal.timeout(REFIRE_MS) },
        );
      },
      { capture: true, signal: settled.signal },
    );
    signal.addEventListener(
      "abort",
      () => {
        done();
        reject(abortError(signal));
      },
      { once: true, signal: settled.signal },
    );
    emit({ type: "park", tool: toolId, prompt: confirmPrompt(el, toolId), confirm: true });
  });
}
