import { Fragment, type ReactNode } from "react";
import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import { type ToolCallCardState, type ToolResultBlock, type ToolTextBlock, useToolCallCard } from "../hooks/use-tool-call-card";
import { MASK, type NestedStep, type TextSegment, type ToolPart } from "../lib/tool-step";
import { Button, buttonVariants } from "../primitives/button";
import { cn } from "../primitives/cn";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockFooter,
  CodeBlockHeader,
  CodeBlockTitle,
} from "../primitives/code-block";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "../primitives/trace";
import { Icon } from "./icons";
import { Text } from "./Text";
import { UICall } from "./UICall";

export { delegateAnswer, toolLabel } from "../lib/tool-step";

/**
 * One tool call (design D15): a catalog component (`ui`) renders itself; any other call is a trace row, replaced
 * whole by `components.ToolCard` when the page passes one.
 */
export function ToolCallCard({ part: sent }: { part: ToolPart }) {
  const ctx = useChatContext();
  // a catalog component (`ui`) renders itself; a failed or unknown one falls through to the row
  const ui = ctx.uiCall?.(sent);
  if (ui) return <UICall call={ui} />;
  return <ToolStep part={sent} />;
}

/** The slot (design D8): `useToolCallCard` once, then `components.ToolCard` or the built-in `ToolStepView`. */
function ToolStep({ part: sent }: { part: ToolPart }) {
  const ctx = useChatContext();
  const state = useToolCallCard(sent);
  const nested = state.nested ? <NestedRun steps={state.nested} /> : undefined;
  const Custom = ctx.components.ToolCard;
  if (Custom) {
    const props = slotProps(ctx, "toolCard", "wa-chat__tool", nested);
    return <Custom {...props} partProps={{ ...props.partProps, ...state.data }} call={state.step} part={sent} {...state.controls} />;
  }
  return <ToolStepView state={state} part={sent} nested={nested} />;
}

/** Props of `ToolStepView`. */
interface ToolStepViewProps {
  /** What `useToolCallCard` returned. */
  state: ToolCallCardState;
  /** The raw part (for `components.ToolResult`). */
  part: ToolPart;
  /** A sub-agent's nested run, already rendered. */
  nested?: ReactNode;
}

/**
 * The built-in row: `toolCard` (the collapsible) > `toolHead` > `toolTrigger` (the button that opens it) > the line
 * (`toolIcon`, `toolName` the title sentence, `toolState` the state word). Open, `toolDetail` holds the question with
 * Show on page, Confirm and Decline (`toolPrompt` … `toolDecline`), the arguments (`toolInput`), a sub-agent's steps
 * (`subagent`) and the result (`toolOutput`, framed by `toolError` when it failed, or `components.ToolResult`).
 */
function ToolStepView({ state, part: sent, nested }: ToolStepViewProps) {
  const ctx = useChatContext();
  const part = usePart();
  const { t } = ctx;
  const card = part("toolCard", "wa-chat__tool");
  const head = part("toolHead", "wa-chat__tool-head");
  const trigger = part("toolTrigger", "wa-chat__tool-trigger");
  const icon = part("toolIcon", "wa-chat__tool-icon");
  const detail = part("toolDetail", "wa-chat__tool-detail");
  const chip = part("toolState", "wa-chat__chip");
  const place = part("toolPlace", "wa-chat__tool-place");
  return (
    <TraceCollapsible
      {...card}
      {...state.data}
      data-runs-on={state.runsOn}
      // the parked row: an accent rule on the start side (a logical side: it follows the reading direction)
      className={cn(state.waiting && "wa:border-s-2 wa:border-primary wa:ps-2", card.className)}
      isExpanded={state.open}
      onExpandedChange={state.setOpen}
    >
      <div {...head} className={cn("wa:flex wa:min-w-0", head.className)}>
        <TraceCollapsibleTrigger {...trigger} data-wa-step={state.stepKey}>
          <TraceLine status={state.status}>
            <TraceIcon {...icon} className={cn(state.icon === "spinner" && "wa:animate-spin", icon.className)}>
              <Icon name={state.icon} />
            </TraceIcon>
            <TraceTitle {...part("toolName", "wa-chat__tool-name")} dir="auto">
              {state.title}
            </TraceTitle>
            {/* the title already says the state in words: this is its short form, for the eye */}
            <TraceDescription
              {...chip}
              data-state={state.call.state}
              aria-hidden="true"
              // a finished call's tick already says "done": the word shows only for a state that needs reading
              className={cn("wa:data-[state=done]:hidden", chip.className)}
            >
              {state.stateLabel}
            </TraceDescription>
            {/* a server call says so, with its `display` line once done (R-ORIGIN-1); a page call's row keeps the
                parts it always had (R-CHAT-10) and says "page" through `data-runs-on` */}
            {state.runsOn === "server" && (
              <TraceDescription
                {...place}
                data-runs-on={state.runsOn}
                dir="auto"
                className={cn("wa:text-xs wa:text-muted-foreground", place.className)}
              >
                {state.place}
                {state.display && ` ${state.display}`}
              </TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>
      </div>
      <TraceCollapsibleContent {...detail} className={cn("wa:flex wa:flex-col wa:gap-md", detail.className)}>
        {state.waiting && <ConfirmPrompt state={state} />}
        {state.input.text && (
          <TextBlock
            block={state.input}
            part="toolInput"
            builtIn="wa-chat__tool-args"
            title={t("tool.input")}
            hiddenLabel={state.hiddenLabel}
            prose={state.delegate}
          />
        )}
        {nested}
        {state.result.text && <Result state={state} part={sent} />}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/**
 * The states `buttonVariants` styles through React Aria's `data-*` attributes, for a plain `<button>`: hover (inside
 * `@media (hover: hover)`), pressed and keyboard focus from the same tokens.
 */
const NATIVE_STATES = {
  default: "wa:hover:bg-primary-hover wa:active:bg-primary-pressed wa:focus-visible:focus-ring",
  outline: "wa:hover:bg-outline-hover wa:active:bg-outline-pressed wa:focus-visible:focus-ring",
} as const;

/**
 * The question of a parked call, on its own line, then Show on page, then Confirm (primary) and Decline (design D17).
 * Confirm and Decline are plain native `<button>`s with the button primitive's classes, not React Aria's `Button`:
 * its press handling cancels Enter and Space on a `type="button"` (outside macOS) and calls `onPress` instead, so no
 * trusted click would reach core's listener and the keyboard could not answer. Core confirms on the person's
 * trusted click (a mouse click, or Enter / Space on the focused button), never on a script's.
 */
function ConfirmPrompt({ state }: { state: ToolCallCardState }) {
  const { t } = useChatContext();
  const part = usePart();
  const prompt = part("toolPrompt", "wa-chat__confirm");
  const show = part("showOnPage", "wa-chat__link");
  const actions = part("toolActions", "wa-chat__confirm-actions");
  const confirm = part("toolConfirm", "wa-chat__button");
  const decline = part("toolDecline", "wa-chat__button");
  return (
    <div {...prompt} className={cn("wa:flex wa:flex-col wa:items-start wa:gap-2", prompt.className)}>
      <p {...part("toolPromptText")} id={state.promptId} dir="auto" className="wa:m-0 wa:text-sm wa:text-foreground">
        {state.prompt}
      </p>
      {/* a server call has nothing on the page to show */}
      {!state.serverControls && (
        <Button {...show} variant="link" size="sm" className={cn("wa:px-0", show.className)} onPress={state.showOnPage}>
          {t("tool.showOnPage")}
        </Button>
      )}
      {state.serverControls && (
        <div {...actions} {...state.actionsProps} className={cn("wa:flex wa:flex-wrap wa:gap-2", actions.className)}>
          {/* native buttons: the answer counts only on the person's own trusted click (R-HITL-7) */}
          <button
            type="button"
            {...confirm}
            aria-describedby={state.promptId}
            className={cn(buttonVariants(), NATIVE_STATES.default, confirm.className)}
            onClick={state.serverControls.confirm}
          >
            {t("tool.confirm")}
          </button>
          <button
            type="button"
            {...decline}
            aria-describedby={state.promptId}
            className={cn(buttonVariants({ variant: "outline" }), NATIVE_STATES.outline, decline.className)}
            onClick={state.serverControls.decline}
          >
            {t("tool.decline")}
          </button>
        </div>
      )}
      {state.controls && (
        <div {...actions} {...state.actionsProps} className={cn("wa:flex wa:flex-wrap wa:gap-2", actions.className)}>
          <button
            {...state.controls.confirmProps}
            {...confirm}
            aria-describedby={state.promptId}
            className={cn(buttonVariants(), NATIVE_STATES.default, confirm.className)}
          >
            {t("tool.confirm")}
          </button>
          <button
            {...state.controls.declineProps}
            {...decline}
            aria-describedby={state.promptId}
            className={cn(buttonVariants({ variant: "outline" }), NATIVE_STATES.outline, decline.className)}
          >
            {t("tool.decline")}
          </button>
        </div>
      )}
    </div>
  );
}

/** A call's result: `components.ToolResult` when the page passes one, else a code block that clamps a long result. */
function Result({ state, part: sent }: { state: ToolCallCardState; part: ToolPart }) {
  const ctx = useChatContext();
  const { result } = state;
  const Custom = ctx.components.ToolResult;
  if (Custom) {
    return (
      <Custom
        {...slotProps(ctx, "toolOutput", "wa-chat__tool-result")}
        call={state.step}
        part={sent}
        text={result.text}
        failed={result.failed}
        long={result.long}
      />
    );
  }
  return (
    <TextBlock
      block={result}
      part="toolOutput"
      builtIn="wa-chat__tool-result"
      title={ctx.t(result.failed ? "step.error" : "tool.output")}
      hiddenLabel={state.hiddenLabel}
      prose
    />
  );
}

/** Props of `TextBlock`. */
interface TextBlockProps {
  /** The text, its segments and its copy state. A result block also clamps. */
  block: ToolTextBlock | ToolResultBlock;
  /** The part of the text itself (`toolInput`, `toolOutput`): its `textContent` is the text alone. */
  part: "toolInput" | "toolOutput";
  /** The 0.4.0 class of that part. */
  builtIn: string;
  /** The block's header ("Input", "Result", "Error"). */
  title: string;
  /** Read in place of a masked value. */
  hiddenLabel: string;
  /** Words rather than code (a task, a result): their own direction, wrapped. */
  prose?: boolean;
}

/** Arguments or a result in a code block: a header with its name and Copy, the text, and Show all for a long result. */
function TextBlock({ block, part: name, builtIn, title, hiddenLabel, prose = false }: TextBlockProps) {
  const { t } = useChatContext();
  const part = usePart();
  const text = part(name, builtIn);
  const copy = part("copyButton", "wa-chat__copy");
  const clamp = "long" in block && block.long;
  const failed = "failed" in block && block.failed;
  return (
    <CodeBlock variant={failed ? "destructive" : "default"} {...(failed ? part("toolError", "wa-chat__tool-error") : {})}>
      <CodeBlockHeader>
        <CodeBlockTitle>{title}</CodeBlockTitle>
        <CodeBlockCopyButton
          {...copy}
          className={cn("wa:ms-auto", copy.className)}
          copied={block.copied}
          onCopy={block.copy}
          copyLabel={t("code.copy")}
          copiedLabel={t("code.copied")}
        />
      </CodeBlockHeader>
      <CodeBlockContent
        {...text}
        data-failed={failed || undefined}
        wrap
        {...(prose && { dir: "auto" })}
        className={cn("wa:max-h-96", clamp && !("expanded" in block && block.expanded) && "wa:max-h-48", text.className)}
      >
        <Segments segments={block.segments} hiddenLabel={hiddenLabel} />
      </CodeBlockContent>
      {clamp && "toggle" in block && (
        <CodeBlockFooter>
          <Button variant="link" size="xs" className="wa:px-0" aria-expanded={block.expanded} onPress={block.toggle}>
            {t(block.expanded ? "step.showLess" : "step.showMore")}
          </Button>
        </CodeBlockFooter>
      )}
    </CodeBlock>
  );
}

/** Text with its masked values drawn as dots and read as "hidden" (never the redactor's token). */
function Segments({ segments, hiddenLabel }: { segments: TextSegment[]; hiddenLabel: string }) {
  return segments.map((s, i) =>
    s.hidden ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the segments of one text, recomputed whole
      <Fragment key={i}>
        <span aria-hidden="true">{MASK}</span>
        <span style={SR_ONLY}>{hiddenLabel}</span>
      </Fragment>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: the segments of one text, recomputed whole
      <Fragment key={i}>{s.text}</Fragment>
    ),
  );
}

/** A sub-agent's run, nested under its delegate call (`subagent`): a trace (`subagentSteps`) of its own calls and replies. */
function NestedRun({ steps }: { steps: NestedStep[] }) {
  const part = usePart();
  if (steps.length === 0) return null;
  return (
    <div {...part("subagent", "wa-chat__nested")}>
      <Trace {...part("subagentSteps", "wa-chat__nested-steps")}>
        {steps.map((s) => (s.kind === "tool" ? <ToolCallCard key={s.part.id} part={s.part} /> : <NestedReply key={s.key} text={s.text} />))}
      </Trace>
    </div>
  );
}

/** A sub-agent's reply inside its run: plain text in its own direction. */
function NestedReply({ text }: { text: string }) {
  const part = usePart();
  const bubble = part("bubble", "wa-chat__bubble");
  return (
    <div {...bubble} dir="auto" className={cn("wa:text-sm wa:text-foreground", bubble.className)}>
      <Text text={text} />
    </div>
  );
}
