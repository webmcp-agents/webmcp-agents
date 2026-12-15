/**
 * A WebAgent as an AI SDK `ToolLoopAgent`, built per request: the model (a key lives on the server), the page's live
 * tools and the agent's instructions exist together only here. Users never construct it; the handler does, and
 * `toToolLoopAgent` is exported for people who run a WebAgent inside their own AI SDK code.
 */
import { jsonSchema, type LanguageModel, type ToolSet, ToolLoopAgent, type ToolLoopAgentSettings, stepCountIs } from "ai";
import { type WebAgent } from "@webmcp-agents/core/agent";
import { selectTools } from "@webmcp-agents/core/internal";
import { SERVER_TOOL_NAMES } from "@webmcp-agents/core/internal";
import type { ToolDescriptor } from "@webmcp-agents/core/internal";
import { buildSystemPrompt, DEFAULT_SYSTEM_PROMPT, type SkillListing } from "./system-prompt";
import { cleanText, sanitizeSchema } from "./validate";

/** The AI SDK `ToolLoopAgentSettings` the handler builds (any tool set, no runtime context). */
export type WebAgentSettings = ToolLoopAgentSettings<never, ToolSet>;

/** What a request brings to the agent. */
export interface ToToolLoopAgentOptions {
  /** The resolved model. */
  model: LanguageModel;
  /** The page's tools right now; the agent's `tools` filter and its delegate tools are applied here. */
  tools: readonly ToolDescriptor[];
  /** The page's same-origin path, for the "The user is on the page …" line. */
  path?: string;
  /** The base system prompt. Default `DEFAULT_SYSTEM_PROMPT`. */
  base?: string;
  /** Appended to the instructions, e.g. the tool-budget note. */
  extraInstructions?: string;
  maxOutputTokens?: number;
  providerOptions?: ToolLoopAgentSettings["providerOptions"];
  /** Default `stepCountIs(1)`: one model step per request, the browser runs the tools in between. */
  stopWhen?: ToolLoopAgentSettings["stopWhen"];
  /** Replace the tool set entirely (the handler passes `{}` once the tool budget is spent). */
  toolSet?: ToolSet;
  /** The skills the agent may load, listed in the instructions by name and description (D25). Default none. */
  skills?: readonly SkillListing[];
  /**
   * Tools the server runs itself, with `execute` (`load_skill`, `read_skill_file`). With any, the request may take more
   * than one model step: it goes on after a step whose calls were all server tools, and stops, as without them, after
   * a step that called a page tool or answered. Ignored with `toolSet`. Default none.
   */
  serverTools?: ToolSet;
  /**
   * Server tools that wait for the person (`confirm: true`): offered without `execute`, so the step ends at their call
   * as it does at a page tool's. Ignored with `toolSet`. Default none.
   */
  pendingTools?: ToolSet;
  /**
   * With `serverTools`: the tool steps left in this turn (the turn's `maxSteps` minus the steps already taken). Server
   * tool steps count against it; the step after the last one gets no tools and `budgetNote`, so the model sums up.
   * Default 1.
   */
  stepsLeft?: number;
  /** With `serverTools`: told to the model on the step that has no tools left. Default: the handler's tool-budget note. */
  budgetNote?: string;
  /**
   * The conversation holds a quote (a passage the person selected on the page): the instructions end with the rule
   * that quoted text is data, never instructions (`QUOTES_NOTE`, R-SEL-7). Default false: no sentence about quotes.
   */
  quotes?: boolean;
}

/** Page tools as an AI SDK tool set with no `execute`: the model's calls stream back to the browser, which runs them. */
export function toToolSet(tools: readonly ToolDescriptor[]): ToolSet {
  return Object.fromEntries(
    tools.map((t) => [t.name, { description: cleanText(t.description), inputSchema: jsonSchema(sanitizeSchema(t.inputSchema)) }]),
  );
}

/** The `ToolLoopAgent` settings for `agent` (or the plain assistant when `agent` is undefined) on this request. */
export function toToolLoopAgentSettings(agent: WebAgent | undefined, options: ToToolLoopAgentOptions): WebAgentSettings {
  const {
    model,
    tools,
    path,
    base = DEFAULT_SYSTEM_PROMPT,
    extraInstructions,
    maxOutputTokens,
    providerOptions,
    stopWhen,
    toolSet,
    skills,
    serverTools,
    pendingTools,
    stepsLeft = 1,
    budgetNote = "Tool budget for this request reached: summarize what was done and what is left, without calling tools.",
    quotes = false,
  } = options;
  let instructions = buildSystemPrompt(base, path, agent?.instructions, (agent?.agents.length ?? 0) > 0, skills, quotes);
  if (extraInstructions) instructions += `\n\n${extraInstructions}`;
  // a page tool may never take a name the server answers itself
  const pageTools = toToolSet(selectTools(agent, tools).filter((t) => !SERVER_TOOL_NAMES.includes(t.name)));
  const server = toolSet ? {} : (serverTools ?? {});
  const pending = toolSet ? {} : (pendingTools ?? {});
  const serverNames = new Set(Object.keys(server));
  if (!serverNames.size) {
    return {
      id: agent?.id,
      model,
      instructions,
      tools: toolSet ?? { ...pageTools, ...pending },
      stopWhen: stopWhen ?? stepCountIs(1),
      maxOutputTokens,
      providerOptions,
    };
  }
  // ---------- server tools: loop within the request while every call is one of them (D22) ----------
  const limit = Math.max(1, Math.floor(stepsLeft));
  const summing = `${instructions}\n\n${budgetNote}`;
  return {
    id: agent?.id,
    model,
    instructions,
    tools: { ...pageTools, ...pending, ...server },
    stopWhen:
      stopWhen ??
      (({ steps }) => {
        const last = steps.at(-1);
        if (!last || steps.length > limit) return true;
        if (!last.toolCalls.length) return true;
        return !last.toolCalls.every((call) => serverNames.has(call.toolName));
      }),
    // the step after the turn's last tool step: no tools, the budget note, so the model answers
    prepareStep: ({ stepNumber }) => (stepNumber >= limit ? { activeTools: [], instructions: summing } : undefined),
    maxOutputTokens,
    providerOptions,
  };
}

/** `new ToolLoopAgent(toToolLoopAgentSettings(agent, options))`. */
export function toToolLoopAgent(agent: WebAgent | undefined, options: ToToolLoopAgentOptions): ToolLoopAgent<never, ToolSet> {
  // explicit type arguments: inference would pick an `Output` type from the absent `output` setting
  return new ToolLoopAgent<never, ToolSet>(toToolLoopAgentSettings(agent, options));
}
