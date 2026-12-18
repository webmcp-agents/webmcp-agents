/**
 * `defineWebAgent`: one agent definition, shared by the browser and the server, the way `defineWebTool` is one tool
 * definition. A WebAgent is plain data (an id, instructions, which page tools it may use, its sub-agents, a model name):
 *
 *   - the browser filters the page's tools through it, runs sub-agents under the cursor, and feeds the on-device model;
 *   - the server looks the agent up by id (the page sends only the id, never instructions) and turns it into an AI SDK
 *     `ToolLoopAgent` for the request (`@webmcp-agents/server`).
 *
 * Sub-agents follow the AI SDK pattern "an agent exposed as a tool": each one becomes a `delegate_to_<id>` tool the
 * parent can call with a task. The chat runs the sub-agent's own loop and hands its answer back as the tool's result.
 *
 * Every agent can also be run from code, with no chat on the page: `await shopper.invoke("Reorder my last purchase.")`.
 *
 * No DOM, React, `ai` or zod here: this module is imported by the browser bundle, `vite.config.ts` and the server file.
 * `invoke` runs the browser loop of `@webmcp-agents/client`, which registers it (see {@link AGENT_RUNNER}) when any of
 * its entries loads; the loop itself is loaded on the first call.
 */
import type { WebTool } from "../web-tool";

import type { AgentAdapter, AgentMessage, ToolCallState, ToolDescriptor, ToolOutput } from "../internal/types";

/** Agent ids: the tool charset, kept short so `delegate_to_<id>` stays a valid tool name. */
export const AGENT_ID = /^[a-zA-Z0-9_.-]{1,64}$/;
/**
 * A skill's name, as the Agent Skills format has it: 1 to 64 lowercase letters, digits and hyphens, not starting or
 * ending with a hyphen, no two hyphens in a row (`returns-policy`). Agents name skills by it (`defineWebAgent({ skills })`).
 * Here, not in `shared.ts`: this file imports nothing at runtime, so `/agent` stays free of the rest of the package.
 */
export const SKILL_NAME = /^(?!-)(?!.*--)[a-z0-9-]{1,64}(?<!-)$/;
/** The prefix of the tool a parent agent calls to hand a task to a sub-agent. */
export const DELEGATE_PREFIX = "delegate_to_";

/** What `defineWebAgent` takes. */
export interface WebAgentConfig {
  /** The agent's name, 1–64 of `a-z A-Z 0-9 _ . -` (e.g. "shopper"). The browser sends it; the server looks it up. */
  id: string;
  /** When this agent is a sub-agent: what it does, for the parent's `delegate_to_<id>` tool description. One sentence. */
  description?: string;
  /**
   * What the agent knows about this site: the flow its tools form, what to ask for, what to avoid. One string or
   * several lines. Appended to the system prompt on the server (cloud) or in the browser (on-device).
   */
  instructions: string | readonly string[];
  /**
   * Which of the page's tools this agent may use: a list of tools (`tools.getCart`, from `defineWebTool`) or tool
   * ids (`"get_cart"`), mixed freely. A listed tool is used while it is registered on the page; page order is kept.
   * Default: every tool on the page.
   */
  tools?: readonly (string | WebTool)[];
  /** Sub-agents: each becomes a `delegate_to_<id>` tool. Their ids must be unique across the whole tree. */
  agents?: readonly WebAgent[];
  /**
   * The model for this agent: the name of one of the server's `models` (`"fast"`), e.g. a cheaper model for a
   * sub-agent, used whatever the chat's selection. `createWebMCPAgentServer` refuses to start when it names a model
   * the server does not define. Default: the chat's model.
   */
  model?: string;
  /** Model steps per user message for this agent; beats the adapter's and the handler's `maxSteps`. */
  maxSteps?: number;
  /**
   * The skills this agent may load, by name (`"returns-policy"`): names only, so the definition stays the same data in
   * the browser and on the server. The server holds the skills (`createWebMCPAgentServer({ skills })`) and checks every
   * name when the server is created. A sub-agent's list is its own. Default: every skill the handler has.
   */
  skills?: readonly string[];
  /**
   * The chat UI components (the `ui` catalog, by id: `"ask_choice"`) this agent may use. The chat's own `ui` allows
   * them for every agent; this list only narrows it for this agent. Default: every component the chat offers.
   */
  ui?: readonly string[];
}

/** A defined agent: frozen data every runtime reads, plus `invoke` to run it from code. */
export interface WebAgent extends Readonly<Omit<WebAgentConfig, "instructions" | "agents" | "tools">> {
  readonly instructions: readonly string[];
  readonly agents: readonly WebAgent[];
  /** The tools it may use, as ids (tool objects given to `defineWebAgent` become their ids). */
  readonly tools?: readonly string[];
  /**
   * The tool objects (from `defineWebTool`) given in `tools`, by id, kept as given: the server offers each with the
   * object's own description and input schema, whatever the page sends. Empty when `tools` named only ids.
   */
  readonly webTools: Readonly<Record<string, WebTool>>;
  /**
   * Run the agent on one message, with no chat on the page: it calls the page's tools (the cursor moves, fields are
   * typed, confirmations wait for the person's click) until it answers. Each call is a fresh conversation.
   *
   *   const { text } = await shopper.invoke("Reorder my last purchase and stop at checkout.");
   *
   * Browser only: on the server it rejects (register the agent with `createWebMCPAgentServer({ agents })` there). Rejects
   * when the run fails (an `Error` with the adapter's message and `code`), and with an `AbortError` when
   * `options.signal` aborts. The browser loop is loaded on the first call.
   */
  invoke(text: string, options?: WebAgentInvokeOptions): Promise<WebAgentResult>;
}

/** Options for `agent.invoke`. */
export interface WebAgentInvokeOptions {
  /**
   * One of the agent server's model names (`createWebMCPAgentServer({ models })`), as `<AgentChat model>`. Default:
   * the server's default. The server is the provider's (`/api/agents` without a provider).
   */
  model?: string;
  /** An on-device model (`createLocalLLM`), as `<AgentChat llm>`: runs instead of the agent server. */
  llm?: AgentAdapter;
  /** Aborting it stops the run: the model, the tool in flight, any sub-agent. `invoke` then rejects with an AbortError. */
  signal?: AbortSignal;
  /** Called whenever a tool call starts, parks on the person's confirmation, or ends: for progress UI. */
  onStep?(step: WebAgentStep): void;
}

/** One tool call an agent made during a run (a sub-agent's calls included). */
export interface WebAgentStep {
  /** The call's id. */
  id: string;
  /** The tool's name (`add_to_cart`, or `delegate_to_<id>` for a hand-off to a sub-agent). */
  tool: string;
  /** The arguments the model sent. */
  input: unknown;
  /** `awaiting-confirmation`: parked on the page until the person clicks (`prompt` says what). */
  state: ToolCallState;
  /** The tool's result, once done. */
  output?: ToolOutput;
  /** The error's text, when it failed or was cancelled. */
  error?: string;
  /** While awaiting confirmation: what the person should click. */
  prompt?: string;
  /**
   * While awaiting confirmation: core's confirm gate is waiting, so the person can also confirm or decline it in the
   * chat (`confirmProps` / `declineProps`). Absent for a tool that only waits on the person (`waitingForUser`).
   */
  confirm?: true;
  /** The sub-agent that made this call, when it was not the agent itself. */
  agent?: string;
}

/** What a finished `agent.invoke` resolves to. */
export interface WebAgentResult {
  /** The agent's answer: the text of its replies in this run, joined. */
  text: string;
  /** Every tool call it made, in order (a sub-agent's calls included, with `agent` set). */
  steps: WebAgentStep[];
  /** The whole conversation: the user's message, then the agent's replies with their tool calls. */
  messages: AgentMessage[];
}

const isAgent = (value: unknown): value is WebAgent =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as WebAgent).id === "string" &&
  Array.isArray((value as WebAgent).instructions) &&
  Array.isArray((value as WebAgent).agents);

/**
 * Define an agent: validates, normalizes `instructions` to lines and freezes the result. Throws a `TypeError` that
 * names the fix, like `defineWebTool`.
 */
export function defineWebAgent(config: WebAgentConfig): WebAgent {
  const { id, description, tools, model, maxSteps, skills, ui } = config;
  if (typeof id !== "string" || !AGENT_ID.test(id)) {
    throw new TypeError(`WebAgent id ${JSON.stringify(id)} is invalid: use 1–64 letters, digits, "_", "." or "-" (e.g. "shopper").`);
  }
  const instructions = (typeof config.instructions === "string" ? [config.instructions] : [...(config.instructions ?? [])])
    .map((line) => (typeof line === "string" ? line.trim() : ""))
    .filter(Boolean);
  if (instructions.length === 0)
    throw new TypeError(`WebAgent "${id}" needs instructions: what the site is and how its tools fit together.`);
  if (maxSteps !== undefined && (!Number.isInteger(maxSteps) || maxSteps < 1)) {
    throw new TypeError(`WebAgent "${id}": maxSteps must be a positive integer, got ${JSON.stringify(maxSteps)}.`);
  }
  if (tools !== undefined && !Array.isArray(tools)) {
    throw new TypeError(`WebAgent "${id}": tools must be a list of tools or tool ids, e.g. [tools.getCart, "add_to_cart"].`);
  }
  if (model !== undefined && (typeof model !== "string" || model.includes("/"))) {
    throw new TypeError(
      `WebAgent "${id}": model names one of the server's models (createWebMCPAgentServer({ models })), e.g. "fast", not a provider id like ${JSON.stringify(model)}.`,
    );
  }
  // a tool object stands for its id and is kept, so the server can pin its description and schema: structural, so a
  // tool from either copy of core (source and dist) counts
  const webTools: Record<string, WebTool> = {};
  const toolIds = Array.isArray(tools)
    ? tools.map((tool: unknown) => {
        if (typeof tool === "string") return tool;
        const toolId = (tool as WebTool | null)?.id;
        if (typeof tool === "object" && typeof toolId === "string") {
          webTools[toolId] = tool as WebTool;
          return toolId;
        }
        throw new TypeError(`WebAgent "${id}": every entry of tools must be a tool id or a tool from defineWebTool().`);
      })
    : undefined;
  if (ui !== undefined) {
    if (!Array.isArray(ui) || ui.some((name) => typeof name !== "string" || !name)) {
      throw new TypeError(`WebAgent "${id}": ui must be a list of chat component ids, e.g. ["ask_choice"].`);
    }
  }
  if (skills !== undefined) {
    if (!Array.isArray(skills)) throw new TypeError(`WebAgent "${id}": skills must be a list of skill names, e.g. ["returns-policy"].`);
    for (const name of skills) {
      if (typeof name !== "string" || !SKILL_NAME.test(name)) {
        throw new TypeError(
          `WebAgent "${id}": the skill name ${JSON.stringify(name)} is invalid: 1 to 64 lowercase letters, digits and hyphens (e.g. "returns-policy").`,
        );
      }
    }
    if (new Set(skills).size !== skills.length) throw new TypeError(`WebAgent "${id}": a skill is named twice in skills.`);
  }
  const agents = [...(config.agents ?? [])];
  for (const sub of agents) {
    // structural, not instanceof: dev resolves this module from source and dist at once, so two copies may coexist
    if (!isAgent(sub)) throw new TypeError(`WebAgent "${id}": every entry of agents must come from defineWebAgent().`);
  }
  const agent: WebAgent = Object.freeze({
    id,
    description,
    instructions: Object.freeze(instructions),
    ...(toolIds && { tools: Object.freeze(toolIds) }),
    webTools: Object.freeze(webTools),
    agents: Object.freeze(agents),
    model,
    maxSteps,
    ...(skills !== undefined && { skills: Object.freeze([...skills]) }),
    ...(ui !== undefined && { ui: Object.freeze([...ui]) }),
    invoke: (text: string, options?: WebAgentInvokeOptions) => invokeWebAgent(agent, text, options),
  });
  flattenWebAgents([agent]); // duplicate ids anywhere in the tree are a definition error, found here, not per request
  return agent;
}

/** `agent.invoke`: refuse where there is no page, else load the browser loop (once) and run. */
async function invokeWebAgent(agent: WebAgent, text: string, options?: WebAgentInvokeOptions): Promise<WebAgentResult> {
  if (typeof document === "undefined") {
    throw new Error(
      `${agent.id}.invoke() runs in the browser: the agent's tools are the page's tools. On the server, register the agent with createWebMCPAgentServer({ agents }) instead.`,
    );
  }
  const load = (globalThis as { [AGENT_RUNNER]?: AgentRunnerLoader })[AGENT_RUNNER];
  if (!load) {
    throw new Error(
      `${agent.id}.invoke() needs @webmcp-agents/client on the page: import it (or @webmcp-agents/client/react or /chat) before calling invoke().`,
    );
  }
  const { invokeAgent } = await load();
  return invokeAgent(agent, text, options);
}

/**
 * Where `@webmcp-agents/client` leaves the loader of its browser loop for `agent.invoke` (a `globalThis` key, so this
 * module imports nothing of the client and two copies of the client find each other). Internal.
 */
const AGENT_RUNNER: unique symbol = Symbol.for("@webmcp-agents/agent-runner");

/** What the client registers under {@link AGENT_RUNNER}: a loader of the browser loop. Internal. */
type AgentRunnerLoader = () => Promise<{
  invokeAgent(agent: WebAgent, text: string, options?: WebAgentInvokeOptions): Promise<WebAgentResult>;
}>;

/** Every agent in the trees, by id (parents and sub-agents alike). Throws on a duplicate id. */
export function flattenWebAgents(agents: readonly WebAgent[]): Map<string, WebAgent> {
  const all = new Map<string, WebAgent>();
  const visit = (agent: WebAgent): void => {
    if (all.has(agent.id)) throw new TypeError(`WebAgent id "${agent.id}" is used twice: every agent and sub-agent needs its own id.`);
    all.set(agent.id, agent);
    for (const sub of agent.agents) visit(sub);
  };
  for (const agent of agents) visit(agent);
  return all;
}

/**
 * The agent as one agent, its sub-agents folded in: a hosted voice session cannot hand a task to a sub-agent (the
 * provider's model runs the call, not the chat's loop), so it gets their tools and instructions itself. Without this,
 * everything a sub-agent owns (a shop's orders) is out of reach by voice. `tools`, `ui`: the union (unset when any
 * agent leaves it unset: every tool); `webTools`: the parent's descriptor wins. The agent itself when it has none.
 */
export function foldSubAgents(agent: WebAgent): WebAgent {
  if (agent.agents.length === 0) return agent;
  const all = [...flattenWebAgents([agent]).values()];
  const union = (pick: (a: WebAgent) => readonly string[] | undefined): readonly string[] | undefined =>
    all.some((a) => pick(a) === undefined) ? undefined : [...new Set(all.flatMap((a) => pick(a) ?? []))];
  const subs = all
    .slice(1)
    .flatMap((sub) => [
      `The ${sub.id} agent's work is yours in this call (${sub.description?.trim() || "its tasks"}): where these instructions hand something to the ${sub.id} agent, do it yourself with its tools.`,
      ...sub.instructions,
    ]);
  const tools = union((a) => a.tools);
  const ui = union((a) => a.ui);
  return Object.freeze({
    ...agent,
    instructions: [...agent.instructions, ...subs],
    agents: [],
    webTools: Object.assign({}, ...all.map((a) => a.webTools).reverse()),
    ...(tools ? { tools } : { tools: undefined }),
    ...(ui ? { ui } : { ui: undefined }),
  });
}

/** `delegate_to_<id>`: the tool a parent calls to hand a task to the sub-agent `id`. */
export const delegateToolName = (agentId: string): string => `${DELEGATE_PREFIX}${agentId}`;
/** True for a `delegate_to_<id>` tool name. */
export const isDelegateTool = (toolName: string): boolean => toolName.startsWith(DELEGATE_PREFIX);

/** The tool descriptor a parent sees for the sub-agent `sub`: a task, and what it should know. */
export function delegateTool(sub: WebAgent): ToolDescriptor {
  const what = sub.description?.trim() || `Hand a task to the ${sub.id} agent.`;
  const own = sub.tools?.length ? ` Its tools: ${sub.tools.join(", ")}.` : "";
  return {
    name: delegateToolName(sub.id),
    description: `${what} It works this page with its own tools and answers with what it did and found. Give it one complete task; it sees nothing else of this conversation.${own}`,
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: 'A complete, self-contained task, e.g. "Check out with promo code WELCOME".' },
        context: { type: "string", description: "Facts it needs: choices the user made, values already known." },
      },
      required: ["task"],
    },
  };
}

/** One line the model gets when it has sub-agents. */
export const DELEGATION_NOTE =
  'Tools named delegate_to_<agent> hand one self-contained task to a specialised agent that works this page itself and answers with what it did. Delegate the whole task at once and don\'t redo its work. Its answer is already shown to the user in the chat, word for word: never repeat or summarise it. Add a sentence only when something is left for the user to do or decide; otherwise reply with a two-word acknowledgement, such as "All set."';

/**
 * The tools an agent sees: the page's tools through its `tools` filter, plus one delegate tool per sub-agent. Delegate
 * tools arriving from outside are dropped (the server rebuilds them from its own registry), and a page tool named
 * like a delegate loses to the delegate. With no agent, the page's tools as they are.
 */
export function selectTools(agent: WebAgent | undefined, tools: readonly ToolDescriptor[]): ToolDescriptor[] {
  const page = tools.filter((t) => !isDelegateTool(t.name));
  if (!agent) return page;
  let own: ToolDescriptor[];
  if (agent.tools) {
    const allowed = new Set(agent.tools);
    own = page.filter((t) => allowed.has(t.name));
  } else own = page;
  return [...own, ...agent.agents.map(delegateTool)];
}
