import { describe, expect, it, vi } from "vitest";
import {
  ELEVENLABS_TOOL_TIMEOUT_SECS,
  ElevenLabsSetupError,
  elevenLabsBridgeTools,
  setupElevenLabsAgent,
} from "../src/server/elevenlabs-setup";
import { REALTIME_BRIDGE_TOOLS } from "../src/server/realtime-handler";

const KEY = "sk_elevenlabs_live_0123456789abcdefghij";
const AGENT = "agent_01testagent";
const BASE = "https://api.elevenlabs.io";

interface StoredTool {
  id: string;
  tool_config: Record<string, unknown>;
}

/**
 * A stand-in for ElevenLabs' tools and agents API, in memory: it stores what it is sent (adding a default of its own to
 * every stored config, as the platform does) and records every request.
 */
function fakeElevenLabs(initial: { tools?: StoredTool[]; toolIds?: string[] } = {}) {
  const tools: StoredTool[] = [...(initial.tools ?? [])];
  let toolIds = [...(initial.toolIds ?? ["tool_existing_webhook"])];
  let next = 1;
  const requests: { method: string; path: string; body?: unknown; key: string | null }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({
      method,
      path: `${url.pathname}${url.search}`,
      ...(body !== undefined && { body }),
      key: new Headers(init?.headers).get("xi-api-key"),
    });
    if (url.origin !== BASE) return new Response("wrong host", { status: 404 });
    if (method === "GET" && url.pathname === "/v1/convai/tools") return Response.json({ tools, has_more: false });
    if (method === "POST" && url.pathname === "/v1/convai/tools") {
      const stored = { id: `tool_${next++}`, tool_config: { ...body.tool_config, execution_mode: "immediate" } };
      tools.push(stored);
      return Response.json(stored);
    }
    const toolMatch = /^\/v1\/convai\/tools\/(.+)$/.exec(url.pathname);
    if (method === "PATCH" && toolMatch) {
      const found = tools.find((t) => t.id === decodeURIComponent(toolMatch[1]!));
      if (!found) return new Response("no tool", { status: 404 });
      found.tool_config = { ...body.tool_config, execution_mode: "immediate" };
      return Response.json(found);
    }
    if (url.pathname === `/v1/convai/agents/${AGENT}`) {
      if (method === "PATCH") toolIds = body.conversation_config.agent.prompt.tool_ids;
      return Response.json({ agent_id: AGENT, conversation_config: { agent: { prompt: { prompt: "Be kind.", tool_ids: toolIds } } } });
    }
    return new Response("unexpected", { status: 500 });
  }) as unknown as typeof globalThis.fetch;
  return {
    fetch,
    requests,
    tools,
    get toolIds() {
      return toolIds;
    },
  };
}

const writes = <T extends { method: string }>(requests: T[]): T[] => requests.filter((r) => r.method !== "GET");

describe("setupElevenLabsAgent (D36, R-VOICE-10)", () => {
  it("creates the two bridge tools as blocking client tools with a 120 s timeout and attaches them", async () => {
    const api = fakeElevenLabs();
    const result = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch: api.fetch });

    expect(result).toEqual({
      agentId: AGENT,
      attached: true,
      tools: [
        { name: "page_tools", id: "tool_1", action: "created" },
        { name: "call_page_tool", id: "tool_2", action: "created" },
      ],
    });
    const created = api.requests
      .filter((r) => r.method === "POST")
      .map((r) => (r.body as { tool_config: Record<string, unknown> }).tool_config);
    expect(created).toHaveLength(2);
    expect(created[0]).toEqual({
      type: "client",
      name: "page_tools",
      description: REALTIME_BRIDGE_TOOLS[0]!.description,
      expects_response: true,
      response_timeout_secs: 120,
    });
    expect(created[1]).toMatchObject({
      type: "client",
      name: "call_page_tool",
      description: REALTIME_BRIDGE_TOOLS[1]!.description,
      expects_response: true,
      response_timeout_secs: ELEVENLABS_TOOL_TIMEOUT_SECS,
      parameters: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" }, arguments: { type: "string" } },
      },
    });
    // the free-form arguments object travels as JSON text, and says so
    expect((created[1]!.parameters as { properties: { arguments: { description: string } } }).properties.arguments.description).toMatch(
      /JSON text/,
    );
    // the agent keeps its own tool and gains the two
    expect(api.toolIds).toEqual(["tool_existing_webhook", "tool_1", "tool_2"]);
    expect(api.requests.every((r) => r.key === KEY)).toBe(true);
  });

  it("changes nothing on a second run", async () => {
    const api = fakeElevenLabs();
    await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch: api.fetch });
    const before = api.requests.length;
    const again = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch: api.fetch });
    expect(again.attached).toBe(false);
    expect(again.tools.map((t) => t.action)).toEqual(["unchanged", "unchanged"]);
    expect(writes(api.requests.slice(before))).toEqual([]);
    expect(api.tools).toHaveLength(2);
    expect(api.toolIds).toEqual(["tool_existing_webhook", "tool_1", "tool_2"]);
  });

  it("updates only a bridge tool attached to this agent", async () => {
    const [pageTools] = elevenLabsBridgeTools();
    const api = fakeElevenLabs({
      tools: [{ id: "tool_old_page", tool_config: { ...pageTools, response_timeout_secs: 20 } }],
      toolIds: ["tool_old_page"],
    });
    const result = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch: api.fetch });
    expect(result.tools).toEqual([
      { name: "page_tools", id: "tool_old_page", action: "updated" },
      { name: "call_page_tool", id: "tool_1", action: "created" },
    ]);
    expect(writes(api.requests).map((r) => `${r.method} ${r.path}`)).toEqual([
      "PATCH /v1/convai/tools/tool_old_page",
      "POST /v1/convai/tools",
      `PATCH /v1/convai/agents/${AGENT}`,
    ]);
    expect(api.toolIds).toEqual(["tool_old_page", "tool_1"]);
  });

  it("leaves another agent's same-named tools alone and creates this agent's own", async () => {
    const [pageTools, callPageTool] = elevenLabsBridgeTools();
    const otherPage = { ...pageTools, response_timeout_secs: 20 };
    const api = fakeElevenLabs({
      tools: [
        { id: "tool_other_page", tool_config: otherPage },
        { id: "tool_other_call", tool_config: { ...callPageTool } },
      ],
      toolIds: ["tool_existing_webhook"],
    });
    const result = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch: api.fetch });
    expect(result.tools).toEqual([
      { name: "page_tools", id: "tool_1", action: "created" },
      { name: "call_page_tool", id: "tool_2", action: "created" },
    ]);
    expect(writes(api.requests).some((r) => r.path.includes("tool_other"))).toBe(false);
    expect(api.tools.find((t) => t.id === "tool_other_page")!.tool_config).toEqual(otherPage);
    expect(api.toolIds).toEqual(["tool_existing_webhook", "tool_1", "tool_2"]);
  });

  it("throws without the key, and masks the key in ElevenLabs' refusal", async () => {
    await expect(setupElevenLabsAgent({ agentId: AGENT, env: {} })).rejects.toThrow(/ELEVENLABS_API_KEY/);
    const fetch = vi.fn(async () => new Response(`bad key ${KEY}`, { status: 401 })) as unknown as typeof globalThis.fetch;
    const failure = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, fetch }).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(ElevenLabsSetupError);
    expect((failure as ElevenLabsSetupError).status).toBe(401);
    expect((failure as Error).message).not.toContain(KEY);
    expect((failure as Error).message).toContain("[REDACTED]");
  });

  it("masks the key it sent when the variable has surrounding whitespace", async () => {
    const fetch = vi.fn(async () => new Response(`bad key ${KEY}`, { status: 401 })) as unknown as typeof globalThis.fetch;
    const failure = await setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: `${KEY}\n` }, fetch }).catch(
      (err: unknown) => err,
    );
    expect((failure as Error).message).not.toContain(KEY);
    expect((failure as Error).message).toContain("[REDACTED]");
  });

  it("refuses a response timeout ElevenLabs does not take", async () => {
    await expect(setupElevenLabsAgent({ agentId: AGENT, env: { ELEVENLABS_API_KEY: KEY }, responseTimeoutSecs: 300 })).rejects.toThrow(
      RangeError,
    );
  });
});
