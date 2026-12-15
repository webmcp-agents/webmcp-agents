import { slotProps, useChatContext, usePart } from "../customize/context";
import { type ReasoningState, useReasoning } from "../hooks/use-reasoning";
import { cn } from "../primitives/cn";
import { TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceIcon, TraceLine, TraceTitle } from "../primitives/trace";
import { Icon } from "./icons";
import { Text } from "./Text";

/** Props of `Reasoning`: one reasoning part of a reply, as `MessageList` has it. */
export interface ReasoningProps {
  /** The thoughts so far. */
  text: string;
  /** The model is still thinking: this part is the last of the reply being written. */
  streaming: boolean;
}

/**
 * The model's thoughts (design D16): calls `useReasoning` once, then renders `components.Reasoning` with its text,
 * `streaming` and `durationMs` when the page replaced it, else the built-in `ReasoningView`. Nothing while there are
 * no thoughts; before the first words of a streaming part, the built-in row is a plain "Thinking" line.
 */
export function Reasoning(props: ReasoningProps) {
  const ctx = useChatContext();
  const state = useReasoning(props);
  const Custom = ctx.components.Reasoning;
  if (!state.hasText && (!state.streaming || Custom)) return null;
  if (Custom) {
    return <Custom {...slotProps(ctx, "reasoning")} text={state.text} streaming={state.streaming} durationMs={state.durationMs} />;
  }
  return <ReasoningView {...state} />;
}

/**
 * The built-in thoughts row: a trace step that opens to the text, closed by default, titled "Thinking" (shimmering)
 * and then "Thought for 5 seconds". Its title and text are not announced as they change (`aria-live="off"` inside the
 * log): nobody wants thoughts read aloud.
 */
export function ReasoningView({ text, streaming, hasText, title, open, setOpen }: ReasoningState) {
  const part = usePart();
  const root = part("reasoning", "wa-chat__reasoning");
  const titleProps = part("reasoningTitle", "wa-chat__reasoning-title");
  const line = (
    <TraceLine status={streaming ? "running" : undefined} aria-live="off">
      <TraceIcon className={cn(streaming && "wa:animate-spin")}>
        <Icon name={streaming ? "spinner" : "info"} />
      </TraceIcon>
      <TraceTitle {...titleProps}>{title}</TraceTitle>
    </TraceLine>
  );
  if (!hasText) {
    return (
      <div {...root} data-state="thinking" className={cn("wa:flex wa:w-full wa:min-w-0", root.className)}>
        {line}
      </div>
    );
  }
  const trigger = part("reasoningTrigger", "wa-chat__reasoning-trigger");
  const body = part("reasoningText", "wa-chat__reasoning-text");
  return (
    <TraceCollapsible {...root} data-state={streaming ? "thinking" : "done"} isExpanded={open} onExpandedChange={setOpen}>
      <TraceCollapsibleTrigger {...trigger}>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <div
          {...body}
          dir="auto"
          aria-live="off"
          className={cn("wa:flex wa:flex-col wa:gap-md wa:text-small wa:text-muted-foreground", body.className)}
        >
          <Text text={text} streaming={streaming} />
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
