import { type AgentServerClient, createAgentServerClient, provideAgentServer } from "@webmcp-agents/core/agent-server";
import type { AgentServerOptions } from "../agent-server";
import type { SkillSources } from "../skills/registry";
import type { StepInput } from "@webmcp-agents/core/testing/internal";

/** Options for {@link mockChatServer}. */
export interface MockChatServerOptions {
  /** The model's steps, one per request (the last repeats). */
  steps: StepInput[];
  /** Require a session, as the agent server does by default: the manifest's `GET` starts it. Default false. */
  session?: boolean;
  /**
   * Agent skills the server holds, as `createWebMCPAgentServer({ skills })` (`defineSkill`, `skillsFrom`,
   * `remoteSkill`): script a load with `loadSkill("<name>")`. The skill's text reaches the model, never the adapter.
   * Default none.
   */
  skills?: SkillSources;
  /**
   * The server's model names, the default first, each playing `steps` (a chat's `model` switcher picks among them).
   * Default `["default"]`.
   */
  models?: readonly string[];
  /** Any other `createWebMCPAgentServer` option (`agents`, `tools`, `telemetry`, `before`…). */
  server?: Omit<AgentServerOptions, "models" | "skills" | "session">;
  /** The server's base path. Default `"/api/agents"`. */
  endpoint?: string;
}

/** A request the server received. */
export interface MockChatServerRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  /** The parsed JSON body (`messages`, `tools`, `agent`, `trace`…); undefined for a GET. */
  body: Record<string, unknown> | undefined;
}

/** A canned answer for {@link MockChatServer.respondOnce}. */
export interface CannedResponse {
  status: number;
  headers?: Record<string, string>;
  /** JSON body. Default `{ error, message }` for the status (429 `rate_limited`, 401 `session_required`…). */
  body?: unknown;
}

/** An in-memory agent server: the real one on a scripted model, behind a `fetch` with a cookie jar. */
export interface MockChatServer {
  /** The server, in memory: requests to its base path and its routes. */
  fetch: typeof fetch;
  /** The page's view of it (`createAgentServerClient` over `fetch`), for a chat or `agent.invoke` to run on. */
  readonly client: AgentServerClient;
  /** Makes it the page's agent server (`provideAgentServer`) until the returned function is called. */
  provide(): () => void;
  /** Every request, in order. */
  readonly requests: MockChatServerRequest[];
  /** Answer the next route request (chat, transcribe…; not the manifest GET) with `response` instead of the server (once; queued in order). */
  respondOnce(response: CannedResponse | Response): void;
}

const ERRORS: Record<number, { error: string; message: string }> = {
  401: { error: "session_required", message: "No chat session: GET this endpoint first (the page does)." },
  403: { error: "forbidden", message: "Cross-site requests are not allowed." },
  429: { error: "rate_limited", message: "Too many requests: try again in a minute." },
  503: { error: "chat_disabled", message: "Chat is not configured on the server." },
};

const toResponse = (canned: CannedResponse | Response): Response =>
  canned instanceof Response
    ? canned
    : new Response(JSON.stringify(canned.body ?? ERRORS[canned.status] ?? { error: "error", message: `Status ${canned.status}.` }), {
        status: canned.status,
        headers: { "content-type": "application/json", ...canned.headers },
      });

/**
 * A fake agent server for the real chat: `createWebMCPAgentServer` on `mockModel(steps)` (its one model, `default`),
 * reached through `fetch` in memory. It records every request and keeps the session cookie like a browser. Needs
 * `@webmcp-agents/client/chat` and `ai`, loaded on the first request.
 *
 * @example
 * const server = mockChatServer({ steps: [toolCall("add_to_cart", { qty: 1 }), text("Added.")], session: true });
 * const release = server.provide(); // <AgentChat> and agent.invoke now run on it
 * server.respondOnce({ status: 429, headers: { "retry-after": "30" } });
 */
export function mockChatServer(options: MockChatServerOptions): MockChatServer {
  if (!options || !Array.isArray(options.steps))
    throw new TypeError('mockChatServer() needs { steps: [...] }, e.g. { steps: [text("Hi.")] }.');
  const requests: MockChatServerRequest[] = [];
  const queue: (CannedResponse | Response)[] = [];
  let cookie: string | undefined;
  let handler: Promise<(req: Request) => Promise<Response>> | undefined;

  const endpoint = (options.endpoint ?? "/api/agents").replace(/\/+$/, "") || "/";

  const load = async () => {
    const [{ createWebMCPAgentServer }, { mockModel }] = await Promise.all([
      import("../index"),
      // the entry, not ./mock-model: importing it hands `ai/test` to the mock model first
      import("./index"),
    ]);
    const server = createWebMCPAgentServer({
      env: {},
      ...options.server,
      ...(options.skills && { skills: options.skills }),
      models: Object.fromEntries((options.models ?? ["default"]).map((name) => [name, mockModel(options.steps)])),
      ...(options.session ? { session: { secret: "mock-chat-server-session-secret-0123456789" } } : { session: false }),
    } as AgentServerOptions);
    return (req: Request) => server.fetch(req);
  };

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(
      new URL(input instanceof Request ? input.url : String(input), "http://localhost"),
      input instanceof Request ? input : init,
    );
    const text = req.method === "GET" || req.method === "HEAD" ? "" : await req.clone().text();
    let body: Record<string, unknown> | undefined;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
    } catch {
      body = { raw: text };
    }
    // the cookie jar: what a browser would send
    const headers = new Headers(req.headers);
    if (cookie && !headers.has("cookie")) headers.set("cookie", cookie);
    requests.push({ method: req.method, url: req.url, headers: Object.fromEntries(headers), body });
    // a canned answer is for a route (chat, transcribe…), never the manifest the client reads first
    const manifest = req.method === "GET" && new URL(req.url).pathname.replace(/\/+$/, "") === endpoint;
    const canned = manifest ? undefined : queue.shift();
    if (canned) return toResponse(canned);
    handler ??= load();
    const res = await (await handler)(new Request(req, { headers }));
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return res;
  }) as typeof fetch;

  const client = createAgentServerClient({ endpoint, fetch: fakeFetch, explicit: true });
  return {
    fetch: fakeFetch,
    client,
    provide: () => provideAgentServer(client),
    requests,
    respondOnce(response) {
      queue.push(response);
    },
  };
}
