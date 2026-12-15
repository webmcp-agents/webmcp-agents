/**
 * Registers the two bridge tools (`page_tools`, `call_page_tool`) as client tools on the store's ElevenLabs agent, once
 * (app code: the library has no ElevenLabs code). An ElevenLabs client tool must exist in the agent's configuration
 * before a conversation can call it, so the page's own tools cannot be registered per session: the bridge is how the
 * agent reaches them all (webmcp-agents/voice/elevenlabs.ts runs them in the page).
 *
 *   ELEVENLABS_API_KEY=… ELEVENLABS_AGENT_ID=… node scripts/setup-elevenlabs.ts   (after `pnpm build` of the packages)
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
 *   (https://elevenlabs.io/docs/eleven-agents/api-reference/agents/update).
 * - Every request carries the `xi-api-key` header.
 */
import { BRIDGE_TOOLS, END_CALL } from "@webmcp-agents/client/voice/realtime";

const ELEVENLABS_API_URL = "https://api.elevenlabs.io";

/**
 * How long the agent waits for a bridge tool's answer, in seconds: ElevenLabs' maximum, to match how long a confirm-gated
 * tool may wait for the person's click (D8). Past it the agent is told the tool did not answer.
 */
const ELEVENLABS_TOOL_TIMEOUT_SECS = 120;

/** Options for {@link setupElevenLabsAgent}. */
interface ElevenLabsSetupOptions {
  /** The ElevenLabs agent to register the bridge tools on, e.g. `"agent_01…"`. Required. */
  agentId: string;
  /** The ElevenLabs API key. */
  key: string;
  /** Seconds the agent waits for a bridge tool's answer, 1–120. Default 120 (`ELEVENLABS_TOOL_TIMEOUT_SECS`). */
  responseTimeoutSecs?: number;
}

/** What happened to one bridge tool. */
interface ElevenLabsSetupTool {
  name: string;
  /** The tool's id on ElevenLabs. */
  id: string;
  /** `created`: it did not exist. `updated`: its definition differed and was replaced. `unchanged`: it was already right. */
  action: "created" | "updated" | "unchanged";
}

/** What {@link setupElevenLabsAgent} did. */
interface ElevenLabsSetupResult {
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
class ElevenLabsSetupError extends Error {
  override name = "ElevenLabsSetupError";
  readonly status: number | undefined;
  // no parameter properties: Node runs this file with type stripping only
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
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
 * The page bridge tools as ElevenLabs client tool configurations (`tool_config`), from the library's definitions
 * (`BRIDGE_TOOLS`): blocking, with the given response timeout. A tool that takes no input has
 * no `parameters`. `end_call` is left out: ElevenLabs has a system tool of that name, which ends its call itself.
 */
function elevenLabsBridgeTools(responseTimeoutSecs: number = ELEVENLABS_TOOL_TIMEOUT_SECS): Record<string, unknown>[] {
  return BRIDGE_TOOLS.filter((tool) => tool.name !== END_CALL).map((tool) => {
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

/** Registers the bridge tools on the agent; throws an `ElevenLabsSetupError` when ElevenLabs refuses (no key in it). */
async function setupElevenLabsAgent(options: ElevenLabsSetupOptions): Promise<ElevenLabsSetupResult> {
  const agentId = options.agentId?.trim();
  if (!agentId) throw new TypeError("[elevenlabs] setupElevenLabsAgent needs agentId: your ElevenLabs agent's id.");
  const timeout = options.responseTimeoutSecs ?? ELEVENLABS_TOOL_TIMEOUT_SECS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120)
    throw new RangeError("[elevenlabs] responseTimeoutSecs must be a whole number of seconds from 1 to 120.");
  const { key } = options;
  const mask = (text: string): string => (key.length >= 8 ? text.split(key).join("[REDACTED]") : text);

  /** One ElevenLabs request; a refusal throws with its status and answer, masked. */
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    let res: Response;
    try {
      res = await fetch(`${ELEVENLABS_API_URL}${path}`, {
        method,
        headers: { "xi-api-key": key, accept: "application/json", ...(body !== undefined && { "content-type": "application/json" }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch (err) {
      throw new ElevenLabsSetupError(mask(`[elevenlabs] ${method} ${path} failed: ${String((err as Error)?.message ?? err)}`));
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 500);
      throw new ElevenLabsSetupError(
        mask(`[elevenlabs] ${method} ${path} answered ${res.status}${detail ? `: ${detail}` : ""}`),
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
      if (!created.id) throw new ElevenLabsSetupError(`[elevenlabs] ElevenLabs created ${name} but answered no id.`);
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

// ---------- run: the agent and key from the environment ----------
const agentId = process.env.ELEVENLABS_AGENT_ID?.trim();
const key = process.env.ELEVENLABS_API_KEY?.trim();
if (!agentId || !key) {
  console.error("Set ELEVENLABS_AGENT_ID and ELEVENLABS_API_KEY to register the bridge tools.");
  process.exit(1);
}
const result = await setupElevenLabsAgent({ agentId, key });
console.log(result.tools.map((t) => `${t.name}: ${t.action}`).join("\n"));
