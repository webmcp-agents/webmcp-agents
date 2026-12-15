"use client";
/**
 * A WebMCP tool call as shadcn/ui's Tool pattern (a Trace line with its input and output). One state the AI SDK has
 * no word for: a call **parked on the page**, waiting for the person's own click (an order, a booking). It renders as
 * an Item with the prompt and, when core's confirm gate is the one waiting, Confirm and Decline buttons. The buttons
 * have no handler: they spread `phase.confirmProps` / `phase.declineProps` (a marker naming the tool, and an
 * accessible name), and core itself accepts only the person's trusted click on such a marker inside library UI (the
 * chat block's `data-web-agents-ui` root). A script's click, or the agent, can never confirm on the person's behalf.
 */
import { createTranslator, type ToolPhase, type Translate } from "@webmcp-agents/client/chat";
import { redactToolCall } from "@webmcp-agents/client";
import type { UIMessage } from "ai";
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

export type AgentToolPart = Extract<UIMessage["parts"][number], { type: "dynamic-tool" }>;

/** English, for a block rendered without the chat's translate function. */
const english = createTranslator();

/** `add_to_cart` → "add to cart". */
export const toolWords = (name: string): string => name.replace(/[_.-]+/g, " ").trim();

const outputText = (output: unknown): string => {
  const content = (output as { content?: { type: string; text?: string }[] } | undefined)?.content;
  return content ? content.map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("\n") : JSON.stringify(output, null, 2);
};

/** `t`: the chat's translate function (`useAgentChat().t`), so the line reads in the page's language. Default English. */
export function AgentTool({ part, phase, t = english }: { part: AgentToolPart; phase?: ToolPhase; t?: Translate }) {
  const words = toolWords(part.toolName);
  const state = phase?.phase ?? (part.state === "output-available" ? "done" : part.state === "output-error" ? "error" : "running");
  const title =
    state === "running"
      ? t("trace.running", { tool: words })
      : state === "parked"
        ? t("trace.waiting", { tool: words })
        : state === "done"
          ? t("trace.done", { tool: words })
          : state === "cancelled"
            ? t("trace.cancelled", { tool: words })
            : t("trace.failed", { tool: words });
  const status = state === "running" ? "running" : state === "error" ? "error" : state === "cancelled" ? "pending" : undefined;
  // as the person sees it: the page's redaction rules and the tool's `sensitive` fields applied (the call itself is unchanged)
  const shown = redactToolCall({
    name: part.toolName,
    input: part.input,
    output: part.state === "output-available" ? part.output : undefined,
    error: part.state === "output-error" ? part.errorText : undefined,
  });
  const input = shown.input && Object.keys(shown.input as object).length ? JSON.stringify(shown.input, null, 2) : "";
  const output = part.state === "output-available" ? outputText(shown.output) : (shown.error ?? "");

  if (state === "parked") {
    return (
      <Item variant="outline" size="sm" data-slot="agent-tool" data-wa-part="toolCard" data-state="parked">
        <ItemContent>
          <ItemTitle>{t("trace.confirmTitle")}</ItemTitle>
          <ItemDescription>{phase?.prompt ?? t("trace.confirmFallback", { tool: words })}</ItemDescription>
        </ItemContent>
        {phase?.confirmProps && phase.declineProps && (
          <ItemActions>
            <Button size="sm" {...phase.confirmProps} data-wa-part="toolConfirm">
              {t("tool.confirm")}
            </Button>
            <Button size="sm" variant="outline" {...phase.declineProps} data-wa-part="toolDecline">
              {t("tool.decline")}
            </Button>
          </ItemActions>
        )}
      </Item>
    );
  }
  return (
    <Trace data-slot="agent-tool" data-wa-part="toolCard" data-state={state}>
      <TraceCollapsible defaultOpen={state === "error"}>
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            <TraceTitle>{title}</TraceTitle>
            {state === "done" && <TraceDescription>{t("trace.doneNote")}</TraceDescription>}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          {input && (
            <CodeBlock size="sm">
              <CodeBlockContent wrap className="max-h-40">
                {input}
              </CodeBlockContent>
            </CodeBlock>
          )}
          {output && (
            <CodeBlock size="sm" variant={state === "error" ? "destructive" : "default"} className="mt-2">
              <CodeBlockContent wrap className="max-h-64">
                {output.replace(/^Error(?: \[[a-z_]+\])?:\s*/, "")}
              </CodeBlockContent>
            </CodeBlock>
          )}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
