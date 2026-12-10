/**
 * `setupElevenLabsAgent` (D36): registers the two bridge tools (`page_tools`, `call_page_tool`) as client tools on the
 * app's ElevenLabs agent, once, from a script. An ElevenLabs client tool must exist in the agent's configuration before
 * a conversation can call it, so the page's own tools cannot be registered per session: the bridge is how the agent
 * reaches them all.
 *
 * Idempotent: a second run finds both tools by name, changes a definition only when it differs, and attaches only
 * what the agent lacks (the agent's other tools are kept).
 *
 * ElevenLabs facts used here (checked 2026-12-10):
 * - Create a tool: `POST /v1/convai/tools`, body `{ tool_config: { type: "client", name, description, parameters,
 *   expects_response, response_timeout_secs } }`, answers `{ id, tool_config, … }`. `parameters` is ElevenLabs' own
 *   object schema (`type`, `properties`, `required`, `description`). `expects_response: true` blocks the conversation
 *   until the client answers; `response_timeout_secs` is 1–120 (default 20)
 *   (https://elevenlabs.io/docs/eleven-agents/api-reference/tools/create).
 * - List tools: `GET /v1/convai/tools?types=client&page_size=100&cursor=…`, answers `{ tools: [{ id, tool_config }],
 *   has_more, next_cursor }` (https://elevenlabs.io/docs/eleven-agents/api-reference/tools/list).
 * - Update a tool: `PATCH /v1/convai/tools/{tool_id}`, body `{ tool_config }`
 *   (https://elevenlabs.io/docs/eleven-agents/api-reference/tools/update).
 * - An agent's tools: `conversation_config.agent.prompt.tool_ids` (`GET /v1/convai/agents/{agent_id}`); set with
 *   `PATCH /v1/convai/agents/{agent_id}`, body `{ conversation_config: { agent: { prompt: { tool_ids } } } }`
 *   (https://elevenlabs.io/docs/eleven-agents/api-reference/agents/update,
 *   https://elevenlabs.io/docs/agents-platform/customization/tools/client-tools).
 * - Every request carries the `xi-api-key` header.
 */
import { ELEVENLABS_API_URL, ELEVENLABS_KEY_ENV, elevenLabsKey, maskElevenLabsKey } from "./elevenlabs-handler";
import { REALTIME_BRIDGE_TOOLS } from "./realtime-handler";

/**
 * How long the agent waits for a bridge tool's answer, in seconds: ElevenLabs' maximum, to match how long a confirm-gated
 * tool may wait for the person's click (D8). Past it the agent is told the tool did not answer.
 */
export const ELEVENLABS_TOOL_TIMEOUT_SECS = 120;

/** Options for {@link setupElevenLabsAgent}. */
export interface ElevenLabsSetupOptions {
  /** The ElevenLabs agent to register the bridge tools on, e.g. `"agent_01…"`. Required. */
  agentId: string;
  /** Where `ELEVENLABS_API_KEY` comes from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /** ElevenLabs' API origin. Default `https://api.elevenlabs.io`. */
  baseUrl?: string;
  /** The `fetch` every request goes through. Default the global `fetch`. */
  fetch?: typeof fetch;
  /** Seconds the agent waits for a bridge tool's answer, 1–120. Default 120 (`ELEVENLABS_TOOL_TIMEOUT_SECS`). */
  responseTimeoutSecs?: number;
}

/** What happened to one bridge tool. */
export interface ElevenLabsSetupTool {
  name: string;
  /** The tool's id on ElevenLabs. */
  id: string;
  /** `created`: it did not exist. `updated`: its definition differed and was replaced. `unchanged`: it was already right. */
  action: "created" | "updated" | "unchanged";
}

/** What {@link setupElevenLabsAgent} did. */
export interface ElevenLabsSetupResult {
  agentId: string;
  tools: ElevenLabsSetupTool[];
  /** Whether the agent's tool list was changed (false on a second run). */
  attached: boolean;
}

/** An ElevenLabs tool as the list answers it. */
interface RemoteTool {
  id: string;
  tool_config?: { name?: string } & Record<string, unknown>;
}

/** A failure talking to ElevenLabs: the message holds the status and ElevenLabs' answer, every key masked. */
export class ElevenLabsSetupError extends Error {
  override name = "ElevenLabsSetupError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * A JSON Schema property as ElevenLabs' object schema takes it. A free-form object (no `properties`, like
 * `call_page_tool`'s `arguments`) cannot be described there, so it becomes a string of JSON text, said so in its
 * description; the browser engine parses it back before the bridge runs the call.
 */
function toElevenLabsProperty(schema: Record<string, unknown>): Record<string, unknown> {
  const description = typeof schema.description === "string" ? schema.description : "";
  if (schema.type === "object") {
    const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    if (!Object.keys(properties).length)
      return { type: "string", description: `${description} Send it as JSON text, e.g. "{\\"qty\\": 2}".`.trim() };
    return toElevenLabsParameters(schema);
  }
  return { type: schema.type, description };
}

/** A bridge tool's JSON Schema as ElevenLabs' object schema. */
function toElevenLabsParameters(schema: Record<string, unknown>): Record<string, unknown> {
  const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
  return {
    type: "object",
    description: typeof schema.description === "string" ? schema.description : "",
    required: Array.isArray(schema.required) ? [...(schema.required as string[])] : [],
    properties: Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, toElevenLabsProperty(value)])),
  };
}

/**
 * The two bridge tools as ElevenLabs client tool configurations (`tool_config`), from the chat server's own copy of
 * the definitions (`REALTIME_BRIDGE_TOOLS`): blocking, with the given response timeout. A tool that takes no input has
 * no `parameters`.
 */
export function elevenLabsBridgeTools(responseTimeoutSecs: number = ELEVENLABS_TOOL_TIMEOUT_SECS): Record<string, unknown>[] {
  return REALTIME_BRIDGE_TOOLS.map((tool) => {
    const takesInput = Object.keys((tool.parameters.properties ?? {}) as object).length > 0;
    return {
      type: "client",
      name: tool.name,
      description: tool.description,
      ...(takesInput && { parameters: toElevenLabsParameters({ ...tool.parameters }) }),
      expects_response: true,
      response_timeout_secs: responseTimeoutSecs,
    };
  });
}

/** Whether `actual` already holds every value of `wanted` (ElevenLabs adds defaults of its own to what it stores). */
function covers(actual: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted))
    return Array.isArray(actual) && actual.length === wanted.length && wanted.every((w, i) => covers(actual[i], w));
  if (typeof wanted === "object" && wanted !== null)
    return (
      typeof actual === "object" &&
      actual !== null &&
      Object.entries(wanted).every(([k, w]) => covers((actual as Record<string, unknown>)[k], w))
    );
  return actual === wanted;
}

/**
 * Registers the two bridge tools on an ElevenLabs agent (D36): creates `page_tools` and `call_page_tool` as client
 * tools that block the conversation until the page answers (`expects_response`, a 120 s response timeout), and adds
 * their ids to the agent's tools. Run it once from a script, and again after upgrading this package; a second run
 * changes nothing. Throws an `ElevenLabsSetupError` when the key is missing or ElevenLabs refuses (its message holds no
 * key).
 *
 * The agent's model and prompt stay as they are on ElevenLabs: the chat handler's model, instructions and skills do not
 * apply to it.
 *
 * @example
 * // scripts/setup-elevenlabs.ts: ELEVENLABS_API_KEY=… ELEVENLABS_AGENT_ID=… node scripts/setup-elevenlabs.ts
 * import { setupElevenLabsAgent } from "@webmcp-agents/chat/server";
 * const result = await setupElevenLabsAgent({ agentId: process.env.ELEVENLABS_AGENT_ID! });
 * console.log(result.tools.map((t) => `${t.name}: ${t.action}`).join("\n"));
 */
export async function setupElevenLabsAgent(options: ElevenLabsSetupOptions): Promise<ElevenLabsSetupResult> {
  const agentId = options.agentId?.trim();
  if (!agentId) throw new TypeError("[web-agents/elevenlabs] setupElevenLabsAgent needs agentId: your ElevenLabs agent's id.");
  const timeout = options.responseTimeoutSecs ?? ELEVENLABS_TOOL_TIMEOUT_SECS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120)
    throw new RangeError("[web-agents/elevenlabs] responseTimeoutSecs must be a whole number of seconds from 1 to 120.");
  const env = options.env ?? (typeof process === "undefined" ? {} : process.env);
  const key = elevenLabsKey(env);
  if (!key) throw new ElevenLabsSetupError(`[web-agents/elevenlabs] Set ${ELEVENLABS_KEY_ENV} to register the bridge tools.`);
  const baseUrl = (options.baseUrl ?? ELEVENLABS_API_URL).replace(/\/+$/, "");
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  /** One ElevenLabs request; a refusal throws with its status and answer, masked. */
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: { "xi-api-key": key, accept: "application/json", ...(body !== undefined && { "content-type": "application/json" }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch (err) {
      throw new ElevenLabsSetupError(
        maskElevenLabsKey(`[web-agents/elevenlabs] ${method} ${path} failed: ${String((err as Error)?.message ?? err)}`, env),
      );
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 500);
      throw new ElevenLabsSetupError(
        maskElevenLabsKey(`[web-agents/elevenlabs] ${method} ${path} answered ${res.status}${detail ? `: ${detail}` : ""}`, env),
        res.status,
      );
    }
    return (await res.json().catch(() => ({}))) as T;
  };

  // ---------- 1. the workspace's client tools, every page ----------
  const existing: RemoteTool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const query = new URLSearchParams({ types: "client", page_size: "100", ...(cursor && { cursor }) });
    const list = await call<{ tools?: RemoteTool[]; has_more?: boolean; next_cursor?: string }>("GET", `/v1/convai/tools?${query}`);
    existing.push(...(list.tools ?? []));
    if (!list.has_more || !list.next_cursor) break;
    cursor = list.next_cursor;
  }

  // ---------- 2. the agent's tools now ----------
  const agentPath = `/v1/convai/agents/${encodeURIComponent(agentId)}`;
  const agent = await call<{ conversation_config?: { agent?: { prompt?: { tool_ids?: unknown } } } }>("GET", agentPath);
  const attachedIds = Array.isArray(agent.conversation_config?.agent?.prompt?.tool_ids)
    ? (agent.conversation_config.agent.prompt.tool_ids as unknown[]).filter((id): id is string => typeof id === "string")
    : [];

  // ---------- 3. each bridge tool: reuse the one on this agent, update it if it differs, or create one ----------
  // a same-named tool on another agent of the workspace is never touched: ElevenLabs tools are shared, so updating it
  // would change that agent too
  const tools: ElevenLabsSetupTool[] = [];
  for (const config of elevenLabsBridgeTools(timeout)) {
    const name = config.name as string;
    const found = existing.find((t) => t.tool_config?.name === name && attachedIds.includes(t.id));
    if (!found) {
      const created = await call<{ id?: string }>("POST", "/v1/convai/tools", { tool_config: config });
      if (!created.id) throw new ElevenLabsSetupError(`[web-agents/elevenlabs] ElevenLabs created ${name} but answered no id.`);
      tools.push({ name, id: created.id, action: "created" });
    } else if (!covers(found.tool_config, config)) {
      await call("PATCH", `/v1/convai/tools/${encodeURIComponent(found.id)}`, { tool_config: config });
      tools.push({ name, id: found.id, action: "updated" });
    } else {
      tools.push({ name, id: found.id, action: "unchanged" });
    }
  }

  // ---------- 4. attach what the agent lacks, keeping its other tools ----------
  const missing = tools.map((t) => t.id).filter((id) => !attachedIds.includes(id));
  if (missing.length)
    await call("PATCH", agentPath, { conversation_config: { agent: { prompt: { tool_ids: [...attachedIds, ...missing] } } } });
  return { agentId, tools, attached: missing.length > 0 };
}
