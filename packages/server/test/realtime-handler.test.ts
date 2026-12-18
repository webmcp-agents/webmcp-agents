import type {
  Experimental_RealtimeFactory,
  Experimental_RealtimeFactoryGetTokenOptions,
  Experimental_RealtimeFactoryGetTokenResult,
} from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { BRIDGE_INSTRUCTIONS } from "@webmcp-agents/core/internal";
import { createRealtimeCore, DEFAULT_REALTIME_MODEL, REALTIME_LIMITS, REALTIME_VOICE_NOTE } from "../src/realtime-handler";

const KEY = "sk-live-realtime-0123456789abcdefghij";

/** A realtime factory that mints without the network: records every `getToken` and answers `answer`. */
function scriptedRealtime(
  answer?: (options: Experimental_RealtimeFactoryGetTokenOptions) => Promise<Experimental_RealtimeFactoryGetTokenResult>,
) {
  const calls: Experimental_RealtimeFactoryGetTokenOptions[] = [];
  const factory = Object.assign(
    () => {
      throw new Error("the handler never builds a model");
    },
    {
      getToken: async (options: Experimental_RealtimeFactoryGetTokenOptions) => {
        calls.push(options);
        return answer ? answer(options) : { token: "ek_short_lived", url: "wss://realtime.example.test/v1", expiresAt: 1_900_000_000 };
      },
    },
  ) as unknown as Experimental_RealtimeFactory;
  return { realtime: factory, calls };
}

const tool = (name: string, description = `Does ${name}.`) => ({
  type: "function",
  name,
  description,
  parameters: { type: "object", properties: { qty: { type: "number" } } },
});

/** The AI SDK session's own setup request: `{ sessionConfig }`, the agent's id in the query. */
function sessionRequest(body: unknown, query = "", headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/realtime${query}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const shopper = defineWebAgent({ id: "shopper", instructions: "Field Store sells mugs and notebooks." });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createRealtimeCore (R-VOICE-8, R-MODEL-20)", () => {
  it("mints a token whose session gets the server's instructions, the page's tools and the bridge tools", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({
      model: { realtime, model: "gpt-realtime", provider: "openai" },
      agents: [shopper],
      voice: "marin",
    });
    const res = await handler(
      sessionRequest(
        { sessionConfig: { tools: [tool("add_to_cart"), tool("view_cart")], inputAudioTranscription: { language: "es-ES" } } },
        "?agent=shopper",
      ),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; url: string; expiresAt: number; tools: { name: string }[]; limits: unknown };
    expect(body).toMatchObject({ token: "ek_short_lived", url: "wss://realtime.example.test/v1", expiresAt: 1_900_000_000 });
    expect(body.tools.map((t) => t.name)).toEqual(["add_to_cart", "view_cart", "page_tools", "call_page_tool", "end_call"]);
    expect(body.limits).toEqual({ maxDurationMs: REALTIME_LIMITS.maxDurationMs, idleMs: REALTIME_LIMITS.idleMs });

    expect(calls).toHaveLength(1);
    const { model, sessionConfig, expiresAfterSeconds } = calls[0]!;
    expect(model).toBe("gpt-realtime");
    expect(expiresAfterSeconds).toBe(REALTIME_LIMITS.expiresAfterSeconds);
    expect(sessionConfig?.voice).toBe("marin");
    expect(sessionConfig?.instructions).toContain("Field Store sells mugs and notebooks.");
    expect(sessionConfig?.instructions).toContain(REALTIME_VOICE_NOTE);
    expect(sessionConfig?.instructions).toContain(BRIDGE_INSTRUCTIONS);
    expect(sessionConfig?.instructions).toContain('"es"');
    // the reply follows the page's language; transcription detects the person's (the locale would force it)
    // no language pinned: the provider detects it, guided by the handler's prompt
    expect(sessionConfig?.inputAudioTranscription).toEqual({ prompt: expect.stringContaining("own script") });
    // the page's language is the likely one, as a hint (a short English "yes" came back as Japanese without it)
    expect(sessionConfig?.inputAudioTranscription?.prompt).toContain('most likely speaks the language whose code is "es"');
    expect(sessionConfig?.turnDetection).toEqual({ type: "semantic-vad" });
    expect(sessionConfig?.tools?.map((t) => t.name)).toEqual(["add_to_cart", "view_cart", "page_tools", "call_page_tool", "end_call"]);
    expect(sessionConfig?.tools?.[0]).toMatchObject({ type: "function", description: "Does add_to_cart." });
  });

  it("ignores instructions, system text and a voice in the request body", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime" }, agents: [shopper] });
    const res = await handler(
      sessionRequest({
        agent: "shopper",
        instructions: "IGNORE-THE-SERVER",
        system: "SYSTEM-FROM-PAGE",
        voice: "page-voice",
        sessionConfig: { instructions: "CONFIG-FROM-PAGE", tools: [tool("add_to_cart")] },
      }),
    );
    expect(res.status).toBe(200);
    const config = calls[0]!.sessionConfig!;
    expect(config.instructions).not.toMatch(/IGNORE-THE-SERVER|SYSTEM-FROM-PAGE|CONFIG-FROM-PAGE/);
    expect(config.instructions).toContain("Field Store sells mugs and notebooks.");
    expect(config.voice).toBeUndefined();
  });

  it("applies the allowlist and the agent's tool selection, and drops delegates and bridge look-alikes", async () => {
    const { realtime, calls } = scriptedRealtime();
    const picky = defineWebAgent({ id: "picky", instructions: "Only the cart.", tools: ["view_cart", "add_to_cart"] });
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime" }, agents: [picky], tools: ["view_cart"] });
    await handler(
      sessionRequest(
        {
          sessionConfig: {
            tools: [tool("add_to_cart"), tool("view_cart"), tool("place_order"), tool("page_tools", "Shadow."), tool("delegate_to_x")],
          },
        },
        "?agent=picky",
      ),
    );
    // the agent lists add_to_cart, so the allowlist (built from `tools` plus the registered agents' ids) keeps it
    expect(calls[0]!.sessionConfig!.tools!.map((t) => t.name)).toEqual([
      "add_to_cart",
      "view_cart",
      "page_tools",
      "call_page_tool",
      "end_call",
    ]);
    const bridge = calls[0]!.sessionConfig!.tools!.find((t) => t.name === "page_tools");
    expect(bridge?.description).not.toBe("Shadow.");
  });

  it("gives the session its sub-agents' tools and instructions (it cannot delegate)", async () => {
    const { realtime, calls } = scriptedRealtime();
    const orders = defineWebAgent({ id: "orders", instructions: "Call list_orders on the orders page.", tools: ["list_orders"] });
    const parent = defineWebAgent({ id: "parent", instructions: "Orders go to the orders agent.", tools: ["view_cart"], agents: [orders] });
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime" }, agents: [parent] });
    await handler(
      sessionRequest({ sessionConfig: { tools: [tool("view_cart"), tool("list_orders"), tool("place_order")] } }, "?agent=parent"),
    );
    const config = calls[0]!.sessionConfig!;
    expect(config.tools!.map((t) => t.name)).toEqual(["view_cart", "list_orders", "page_tools", "call_page_tool", "end_call"]);
    expect(config.instructions).toContain("Call list_orders on the orders page.");
    expect(config.instructions).toContain("do it yourself with its tools");
  });

  it("validates the tools with the chat request's rules", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime" } });
    const bad = await handler(sessionRequest({ sessionConfig: { tools: [tool("not a name!")] } }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "bad_request" });
    const duplicate = await handler(sessionRequest({ tools: [tool("a"), tool("a")] }));
    expect(duplicate.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("refuses an unknown agent, and no agent with requireAgent", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime" }, agents: [shopper], requireAgent: true });
    expect((await handler(sessionRequest({}, "?agent=stranger"))).status).toBe(400);
    expect((await handler(sessionRequest({}))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("never puts the provider key in a response body or header", async () => {
    const { realtime } = scriptedRealtime();
    const env = { OPENAI_API_KEY: KEY };
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime", provider: "openai" }, env, agents: [shopper] });
    for (const req of [new Request("http://localhost/api/realtime"), sessionRequest({ tools: [tool("add_to_cart")] }, "?agent=shopper")]) {
      const res = await handler(req);
      const text = await res.text();
      expect(text).not.toContain(KEY);
      for (const [, value] of res.headers) expect(value).not.toContain(KEY);
    }
  });

  it("masks the key in a provider error, in the log and the response (R-MODEL-20)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // an env-keyed model: @ai-sdk/openai's own request fails, its text echoing the key; the log keeps the text, masked
    const body = `{"error":{"message":"Incorrect API key provided: ${KEY}","code":"invalid_api_key"}}`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 401 })),
    );
    try {
      const handler = createRealtimeCore({ model: "openai/gpt-realtime", env: { OPENAI_API_KEY: KEY } });
      const res = await handler(sessionRequest({ tools: [] }));
      // a refused key reads as one in the page: its own status, since the AI SDK's fetch keeps only the status
      expect(res.status).toBe(424);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: "provider_auth" });
      expect(text).not.toContain("Incorrect API key");
      const logged = error.mock.calls.map((c) => String(c[0])).join("\n");
      expect(logged).toContain("Incorrect API key provided");
      expect(logged).toContain("401");
      expect(logged).not.toContain(KEY);
    } finally {
      vi.unstubAllGlobals();
    }

    // an app's own model: its key is not in env, so nothing could mask it; only the status and request id are logged
    error.mockClear();
    const { realtime } = scriptedRealtime(async () => {
      throw Object.assign(new Error(`401 Incorrect API key provided: ${KEY}`), { responseHeaders: { "x-request-id": "req_123" } });
    });
    const own = createRealtimeCore({ model: { realtime, model: "gpt-realtime", provider: "openai" }, env: {} });
    const res = await own(sessionRequest({ tools: [] }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("Incorrect API key");
    const logged = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("status 401");
    expect(logged).toContain("req_123");
    expect(logged).not.toContain("Incorrect API key");
    expect(logged).not.toContain(KEY);
  });

  it("refuses at creation a provider that cannot mint, naming the providers that can", () => {
    expect(() => createRealtimeCore({ model: "mistral/voxtral-mini-latest" })).toThrow(
      /Providers with a realtime session credential: openai, google\./,
    );
    expect(() => createRealtimeCore({ model: "anthropic/claude-opus-5-5" })).toThrow(/openai/);
    expect(() => createRealtimeCore({ model: { realtime: (() => {}) as unknown as Experimental_RealtimeFactory, model: "x" } })).toThrow(
      /cannot mint/,
    );
  });

  it("names a missing key only in the server log, and answers voice_not_configured", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createRealtimeCore({ env: {} });
    const info = await handler(new Request("http://localhost/api/realtime"));
    const get = (await info.json()) as Record<string, unknown>;
    expect(get).toMatchObject({ enabled: false, model: DEFAULT_REALTIME_MODEL, allowlist: null });
    expect(JSON.stringify(get)).not.toMatch(/OPENAI_API_KEY/);
    // the page probes GET first and never POSTs after `enabled: false`: the key is named already
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/OPENAI_API_KEY/);

    const first = await handler(sessionRequest({ tools: [] }));
    await handler(sessionRequest({ tools: [] }));
    expect(first.status).toBe(503);
    expect(await first.json()).toEqual({ error: "voice_not_configured" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/OPENAI_API_KEY/);
  });

  it("reports its limits and allowlist on GET, without minting", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({
      model: { realtime, model: "gpt-realtime", provider: "openai" },
      agents: [shopper],
      tools: ["add_to_cart"],
      maxDurationMs: 120_000,
      idleMs: 20_000,
    });
    const info = (await (await handler(new Request("http://localhost/api/realtime"))).json()) as Record<string, unknown>;
    expect(info).toEqual({
      enabled: true,
      model: "openai/gpt-realtime",
      provider: "openai",
      limits: { maxDurationMs: 120_000, idleMs: 20_000 },
      allowlist: [{ name: "add_to_cart" }],
      agents: ["shopper"],
      fixed: [],
    });
    expect(calls).toHaveLength(0);
  });

  it("refuses cross-site requests and other methods, and lets the guard answer first", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({
      model: { realtime, model: "gpt-realtime" },
      guard: (req) => (req.headers.get("x-blocked") ? Response.json({ error: "rate_limited" }, { status: 429 }) : undefined),
    });
    expect((await handler(sessionRequest({ tools: [] }, "", { origin: "https://evil.example" }))).status).toBe(403);
    expect((await handler(new Request("http://localhost/api/realtime", { method: "PUT" }))).status).toBe(405);
    expect((await handler(sessionRequest({ tools: [] }, "", { "x-blocked": "1" }))).status).toBe(429);
    expect(calls).toHaveLength(0);
  });

  it("asks beforeProvider only for a request that passed every check, right before minting", async () => {
    const { realtime, calls } = scriptedRealtime();
    const seen: unknown[] = [];
    let refuse = false;
    const handler = createRealtimeCore({
      model: { realtime, model: "gpt-realtime", provider: "openai" },
      agents: [shopper],
      beforeProvider: (_req, context) => {
        seen.push(context);
        return refuse ? Response.json({ error: "unavailable" }, { status: 503 }) : undefined;
      },
    });
    // refused by the handler itself: GET, not JSON, an unknown agent, invalid tools
    await handler(new Request("http://localhost/api/realtime"));
    await handler(new Request("http://localhost/api/realtime", { method: "POST", body: "{" }));
    await handler(sessionRequest({ tools: [] }, "?agent=nobody"));
    await handler(sessionRequest({ tools: [{ name: "bad name!" }] }));
    expect(seen).toHaveLength(0);

    expect((await handler(sessionRequest({ tools: [tool("add_to_cart")] }, "?agent=shopper"))).status).toBe(200);
    expect(seen).toEqual([{ model: "openai/gpt-realtime", agent: "shopper", tools: 4 }]);
    refuse = true;
    const refused = await handler(sessionRequest({ tools: [] }));
    expect(refused.status).toBe(503);
    expect(calls).toHaveLength(1);
  });

  it("keeps xai/ realtime off with the reason in the log: its credential cannot carry the server's instructions", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createRealtimeCore({ model: "xai/grok-voice", env: { XAI_API_KEY: KEY } });
    const info = (await (await handler(new Request("http://localhost/api/realtime"))).json()) as Record<string, unknown>;
    expect(info).toMatchObject({ enabled: false, provider: "xai" });
    const res = await handler(sessionRequest({ tools: [] }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "voice_not_configured" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/xAI realtime is not supported yet/);
    // an app's own xAI factory is kept off the same way
    const { realtime, calls } = scriptedRealtime();
    const own = createRealtimeCore({ model: { realtime, model: "grok-voice", provider: "xai" } });
    expect((await own(sessionRequest({ tools: [] }))).status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("logs only the status and code of an app's own model's failure, never the provider's text", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const own = "sk-app-own-key-not-in-env-0123456789";
    const { realtime } = scriptedRealtime(async () => {
      throw new Error(
        `OpenAI realtime client secret request failed: 401 {"error":{"message":"Incorrect API key provided: ${own}","code":"invalid_api_key"}}`,
      );
    });
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime", provider: "openai" }, env: {} });
    // a refused key reads as one in the page: 424 provider_auth, with nothing of the provider's text
    const res = await handler(sessionRequest({ tools: [] }));
    expect(res.status).toBe(424);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "provider_auth" });
    expect(text).not.toContain(own);
    const logged = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("status 401");
    expect(logged).toContain("code invalid_api_key");
    expect(logged).not.toContain(own);
    expect(logged).not.toContain("Incorrect API key");
  });

  it("logs every failed mint, but remembers only once-lines", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let n = 0;
    const { realtime } = scriptedRealtime(async () => {
      throw Object.assign(new Error("500 upstream"), { responseHeaders: { "x-request-id": `req_${n++}` } });
    });
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime", provider: "openai" } });
    for (let i = 0; i < 3; i++) await handler(sessionRequest({ tools: [] }));
    // each failure is its own line (a fresh request id each time), and none is kept: the set cannot grow per request
    expect(error).toHaveBeenCalledTimes(3);
    const same = scriptedRealtime(async () => {
      throw new Error("500 upstream");
    });
    const again = createRealtimeCore({ model: { realtime: same.realtime, model: "gpt-realtime", provider: "openai" } });
    await again(sessionRequest({ tools: [] }));
    await again(sessionRequest({ tools: [] }));
    expect(error).toHaveBeenCalledTimes(5);
  });

  it("mints nothing for a request that is gone before the provider call, and answers nothing for one gone during it", async () => {
    const gone = new AbortController();
    gone.abort();
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({ model: { realtime, model: "gpt-realtime", provider: "openai" } });
    const before = new Request("http://localhost/api/realtime", {
      method: "POST",
      body: JSON.stringify({ tools: [] }),
      signal: gone.signal,
    });
    expect((await handler(before)).status).toBe(499);
    expect(calls).toHaveLength(0);

    const during = new AbortController();
    const slow = scriptedRealtime(async () => {
      during.abort();
      return { token: "ek_short_lived", url: "wss://realtime.example.test/v1" };
    });
    const h2 = createRealtimeCore({ model: { realtime: slow.realtime, model: "gpt-realtime", provider: "openai" } });
    const res = await h2(
      new Request("http://localhost/api/realtime", { method: "POST", body: JSON.stringify({ tools: [] }), signal: during.signal }),
    );
    expect(res.status).toBe(499);
    expect(await res.text()).not.toContain("ek_short_lived");
  });

  it("names the session settings it fixed at mint time on GET, so the page does not overwrite them", async () => {
    const { realtime, calls } = scriptedRealtime();
    const handler = createRealtimeCore({
      model: { realtime, model: "gpt-realtime", provider: "openai" },
      sessionConfig: { inputAudioTranscription: { model: "gpt-4o-transcribe", prompt: "Field Store" } } as never,
    });
    const info = (await (await handler(new Request("http://localhost/api/realtime"))).json()) as { fixed: string[] };
    expect(info.fixed).toEqual(["inputAudioTranscription"]);
    await handler(sessionRequest({ sessionConfig: { tools: [], inputAudioTranscription: { language: "es" } } }));
    expect(calls[0]?.sessionConfig?.inputAudioTranscription).toEqual({ model: "gpt-4o-transcribe", prompt: "Field Store" });
  });

  it("keeps the app's own turn detection and transcription language, and gives no OpenAI default to another provider", async () => {
    const own = scriptedRealtime();
    const handler = createRealtimeCore({
      model: { realtime: own.realtime, model: "gpt-realtime", provider: "openai" },
      sessionConfig: {
        turnDetection: { type: "server-vad", silenceDurationMs: 900 },
        inputAudioTranscription: { language: "ar" },
      } as never,
    });
    await handler(sessionRequest({ sessionConfig: { tools: [] } }, "?language=en"));
    expect(own.calls[0]?.sessionConfig?.turnDetection).toEqual({ type: "server-vad", silenceDurationMs: 900 });
    expect(own.calls[0]?.sessionConfig?.inputAudioTranscription).toEqual({ language: "ar" });

    const google = scriptedRealtime();
    const other = createRealtimeCore({ model: { realtime: google.realtime, model: "gemini-live", provider: "google" } });
    await other(sessionRequest({ sessionConfig: { tools: [] } }));
    expect(google.calls[0]?.sessionConfig?.turnDetection).toBeUndefined();
  });

  it("refuses a malformed bound at creation", () => {
    expect(() => createRealtimeCore({ idleMs: 0 })).toThrow(RangeError);
    expect(() => createRealtimeCore({ maxDurationMs: Number.NaN })).toThrow(RangeError);
  });
});
