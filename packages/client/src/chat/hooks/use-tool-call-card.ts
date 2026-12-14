import { UI_HOST_ATTR } from "@webmcp-agents/core";
import { type FocusEvent, type MouseEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import type { WebAgentStep } from "@webmcp-agents/core/agent";
import { isDelegateTool } from "@webmcp-agents/core/internal";
import { useChatContext } from "../customize/context";
import type { IconName } from "../customize/types";
import {
  copyableText,
  inputText,
  isDeclined,
  isLongResult,
  maskedSegments,
  type NestedStep,
  nestedSteps,
  resultText,
  STATE_KEY,
  STATUS_DATA,
  stepName,
  stepTitle,
  type TextSegment,
  type ToolPart,
  toStep,
  waitsForPerson,
} from "../lib/tool-step";
import type { TraceStatus } from "../primitives/trace";
import { redactToolCall } from "../redact";
import { type ConfirmControls, confirmControls } from "../session/confirm-controls";
import { useCopy } from "./use-copy";

/** A block of text the row shows (the arguments, the result), ready to draw and copy. */
export interface ToolTextBlock {
  /** The text, redacted (masked values still read as the redactor's token). Empty when the row shows none. */
  text: string;
  /** `text` split around masked values: draw a hidden one as dots with `hiddenLabel` for screen readers. */
  segments: TextSegment[];
  /** True right after a copy (the copy button's check and announcement). */
  copied: boolean;
  /** Copies `text`, masked values as dots. */
  copy(): void;
}

/** The result block: a {@link ToolTextBlock}, plus whether it is an error and how much of it shows. */
export interface ToolResultBlock extends ToolTextBlock {
  /** The call failed: `text` is its error message, without the `Error [code]:` prefix. */
  failed: boolean;
  /** Long enough that the row clamps it until the person asks for all of it (`toggle`). */
  long: boolean;
  /** The person asked for all of a long result. */
  expanded: boolean;
  /** Shows all of a long result, or clamps it again. */
  toggle(): void;
}

/** What `useToolCallCard` returns: everything a tool row draws, and its handlers. */
export interface ToolCallCardState {
  /** The call as the person sees it: input, output and error through the page's redactor. */
  call: ToolPart;
  /** The call as `agent.invoke` reports it (redacted), for a custom `ToolCard` or `ToolResult`. */
  step: WebAgentStep;
  /** The row's title, a sentence from the catalog per state ("Running Add to cart", "You declined Checkout"). */
  title: string;
  /** The short state word (`toolState`, the 0.6.0 chip): "Done", "Failed", "Waiting for you". */
  stateLabel: string;
  /** The trace line's status: `running` shimmers the title, `error` colours it; undefined otherwise. */
  status: TraceStatus | undefined;
  /** The state's icon (`spinner` turns). Never the only signal: the title says the state. */
  icon: IconName;
  /** The attributes 0.4.0 selectors match, for the row's root: `data-state`, `data-status`, `data-agent`. */
  data: { "data-state": ToolPart["state"]; "data-status": string; "data-agent": true | undefined };
  /** The call runs a sub-agent (`delegate_to_<id>`). */
  delegate: boolean;
  /** The person refused the call (Decline). */
  declined: boolean;
  /** Whether the row is open. Opens by itself while the call (or one inside its sub-agent) waits for the person. */
  open: boolean;
  /** Opens or closes the row (the person's toggle; reset the next time the wait starts or ends). */
  setOpen(open: boolean): void;
  /** The call itself waits for the person (`awaiting-confirmation`): the row shows its question. */
  waiting: boolean;
  /** The question while waiting: the page's prompt, or `tool.confirmOnPage`. */
  prompt: string;
  /** The question's element id: Confirm and Decline are described by it. */
  promptId: string;
  /** Confirm and Decline's props, while core's confirm gate waits on this call; spread each on a native button. */
  controls: ConfirmControls | undefined;
  /** The value of the row header's `data-wa-step`: where focus goes back when Confirm or Decline disappears. */
  stepKey: string;
  /** Spread on the element around Confirm and Decline: remembers that focus was there. */
  actionsProps: { onFocus(e: FocusEvent<HTMLElement>): void; onBlur(e: FocusEvent<HTMLElement>): void };
  /** Scrolls the page to the control the call waits on. */
  showOnPage(): void;
  /** The arguments block (empty `text`: none to show). */
  input: ToolTextBlock;
  /** The result block (empty `text`: none to show). */
  result: ToolResultBlock;
  /** A sub-agent's run, step by step; undefined for any other call. */
  nested: NestedStep[] | undefined;
  /** Read in place of a masked value (`tool.hidden`). */
  hiddenLabel: string;
  /** Where the call ran (R-ORIGIN-1): `"server"` for a server tool or a skill load, else `"page"`. */
  runsOn: "page" | "server";
  /** `runsOn` in words, for the row (`tool.onPage`, `tool.onServer`). */
  place: string;
  /** A finished server call's line: its `display`, or `tool.serverDone` ("✓ done"). Undefined for any other call. */
  display: string | undefined;
  /**
   * Confirm and Decline's click handlers while a `confirm: true` server call waits in the chat (R-STOOL-6): put each
   * on a native `<button>`. Only the person's own trusted click answers; a script's `.click()` does nothing.
   */
  serverControls: { confirm(e: MouseEvent<HTMLElement>): void; decline(e: MouseEvent<HTMLElement>): void } | undefined;
}

/** The control a waiting call is parked on, else the tool's own element. Never one inside library UI. */
function waitingControl(name: string): Element | null {
  const byName = `[toolname="${CSS.escape(name)}"]`;
  const marked = [...document.querySelectorAll("[data-agent-active]")].find((el) => !el.closest(`[${UI_HOST_ATTR}]`));
  return document.querySelector(`${byName} [data-tool-submit-active]`) ?? marked ?? document.querySelector(byName);
}

/**
 * A tool call's row (design D15, D17): its redacted call, title sentence, state and icon, whether it is open, its
 * question and Confirm / Decline props while parked, its arguments and result as copyable blocks, and a sub-agent's
 * steps. Focus that was on Confirm or Decline moves to the row's header when they disappear (the call was answered),
 * never to `<body>`.
 */
export function useToolCallCard(sent: ToolPart): ToolCallCardState {
  const { t, answerServerCall } = useChatContext();
  // ---------- 1. what the person sees: through the page's redactor ----------
  const shown = redactToolCall({ name: sent.name, input: sent.input, output: sent.output, error: sent.error });
  const call = { ...sent, input: shown.input, output: shown.output, error: shown.error } as ToolPart;
  const delegate = isDelegateTool(call.name);
  const declined = isDeclined(sent);
  // a `confirm: true` server call asked in the chat: no page control, the card's own Confirm and Decline (D12)
  const serverWaiting = sent.serverConfirm === true && sent.state === "awaiting-answer";
  const waiting = call.state === "awaiting-confirmation" || serverWaiting;
  const runsOn = sent.runsOn === "server" ? "server" : "page";

  // ---------- 2. open while the person is needed, else as the person left it ----------
  const needed = waitsForPerson(sent) || serverWaiting;
  const [toggled, setToggled] = useState<boolean | undefined>(undefined);
  const [lastNeeded, setLastNeeded] = useState(needed);
  if (lastNeeded !== needed) {
    // the wait started or ended: the row follows it again (adjusting state during render, no effect frame)
    setLastNeeded(needed);
    setToggled(undefined);
  }
  const open = toggled ?? needed;

  // ---------- 3. focus after Confirm / Decline (UX T1) ----------
  const stepKey = useId();
  const promptId = `${stepKey}-prompt`;
  const focusedActions = useRef<Document | ShadowRoot | null>(null);
  const onFocus = useCallback((e: FocusEvent<HTMLElement>) => {
    focusedActions.current = e.currentTarget.getRootNode() as Document | ShadowRoot;
  }, []);
  const onBlur = useCallback((e: FocusEvent<HTMLElement>) => {
    // focus moved to a real element elsewhere: forget it. A removed button blurs to nothing; that case is ours.
    if (e.relatedTarget instanceof Element && !e.currentTarget.contains(e.relatedTarget)) focusedActions.current = null;
  }, []);
  useEffect(() => {
    if (waiting) return;
    const root = focusedActions.current;
    focusedActions.current = null;
    if (!root) return;
    const active = root.activeElement ?? document.activeElement;
    if (active && active !== document.body) return;
    const header = root.querySelector<HTMLElement>(`[data-wa-step="${CSS.escape(stepKey)}"]`);
    header?.focus();
  }, [waiting, stepKey]);

  // ---------- 4. the blocks: arguments and result ----------
  const inputCopy = useCopy();
  const resultCopy = useCopy();
  const [expanded, setExpanded] = useState(false);
  const input = inputText(call);
  const result = resultText(call);

  const answer = useCallback(
    (approve: boolean) => (e: MouseEvent<HTMLElement>) => {
      // the native event: a trusted click inside library UI is the only answer that counts
      answerServerCall?.(sent, approve, e.nativeEvent);
    },
    [answerServerCall, sent],
  );

  const showOnPage = useCallback(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    waitingControl(sent.name)?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [sent.name]);

  return {
    call,
    step: toStep(call),
    title: stepTitle(sent, t),
    stateLabel: t(STATE_KEY[call.state]),
    status: call.state === "running" ? "running" : call.state === "error" ? "error" : undefined,
    icon:
      call.state === "running"
        ? "spinner"
        : call.state === "done"
          ? "check"
          : call.state === "error"
            ? "alert"
            : call.state === "cancelled"
              ? "cancel"
              : "info",
    data: { "data-state": call.state, "data-status": STATUS_DATA[call.state], "data-agent": delegate || undefined },
    delegate,
    declined,
    open,
    setOpen: setToggled,
    waiting,
    prompt: serverWaiting ? t("tool.confirmServer", { tool: stepName(sent, t) }) : (call.prompt ?? t("tool.confirmOnPage")),
    promptId,
    // No handler: core confirms on the person's trusted click on these markers (inside the chat's library-UI host).
    controls: confirmControls(sent, t),
    stepKey,
    actionsProps: { onFocus, onBlur },
    showOnPage,
    input: {
      text: input,
      segments: maskedSegments(input),
      copied: inputCopy.copied,
      copy: () => inputCopy.copy(copyableText(input)),
    },
    result: {
      text: result,
      segments: maskedSegments(result),
      copied: resultCopy.copied,
      copy: () => resultCopy.copy(copyableText(result)),
      failed: call.state === "error",
      long: isLongResult(result),
      expanded,
      toggle: () => setExpanded((v) => !v),
    },
    nested: call.agent ? nestedSteps(call.agent.messages) : undefined,
    hiddenLabel: t("tool.hidden"),
    runsOn,
    place: t(runsOn === "server" ? "tool.onServer" : "tool.onPage"),
    display:
      runsOn === "server" && call.state === "done"
        ? result
          ? t("tool.serverResult", { display: result })
          : t("tool.serverDone")
        : undefined,
    serverControls: serverWaiting && answerServerCall ? { confirm: answer(true), decline: answer(false) } : undefined,
  };
}
