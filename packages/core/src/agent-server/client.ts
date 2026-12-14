/**
 * The browser's side of the agent server (`createWebMCPAgentServer`): one manifest `GET` per client, the session it
 * starts (with the app's challenge when the server asks for one), and every route's URL derived from one base path.
 * `<WebAgentsProvider endpoint challenge>` creates one per mount; the chat, the voice engines and the telemetry relay
 * read it (in React through the provider, elsewhere through `currentAgentServer()`).
 */
import { type AgentServerFeature, type AgentServerManifest, CHALLENGE_HEADER } from "./manifest";

/** The base path a provider uses when it is given none. */
export const DEFAULT_AGENT_ENDPOINT = "/api/agents";

/**
 * Produces the token for a server's challenge from the public part its manifest carries (a site key): app code, so
 * no vendor is named by the library. A throw or an empty string starts no session.
 */
export type AgentServerChallenge = (publicPart: Readonly<Record<string, unknown>>) => string | Promise<string>;

/** Options for `createAgentServerClient`. */
export interface AgentServerClientOptions {
  /** The server's base path. Default `"/api/agents"`. */
  endpoint?: string;
  /** Answers the server's challenge, when its manifest carries one. Default: none. */
  challenge?: AgentServerChallenge;
  /** Injectable for tests. Default `globalThis.fetch`. */
  fetch?: typeof fetch;
  /**
   * The app named `endpoint` itself. Without it a `404` (or a page instead of JSON) at the default path means "this
   * app has no agent server" and is not logged; with it, it is a mistake worth a console line. Default false.
   */
  explicit?: boolean;
}

/** Where the manifest is: loading, read, or not readable (`missing`: no agent server at that path). */
export type AgentServerState =
  | { status: "loading" }
  | {
      status: "ready";
      manifest: AgentServerManifest;
      /** Why no session could start: the server asks for a challenge and the page has none, or the challenge failed. */
      session?: "challenge-missing" | "challenge-failed";
    }
  | { status: "error"; reason: "missing" | "unreachable"; message: string };

/** One agent server, as the page sees it. */
export interface AgentServerClient {
  /** The base path, without a trailing slash. */
  readonly endpoint: string;
  /** The app named the endpoint (a missing server is then a mistake, not "no server here"). */
  readonly explicit: boolean;
  /** A route's URL: `{endpoint}/{feature}`. */
  url(feature: AgentServerFeature): string;
  /** The manifest's state now. */
  state(): AgentServerState;
  /** The manifest once read, else undefined. */
  manifest(): AgentServerManifest | undefined;
  /** Called on every state change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Reads the manifest, once per client: later calls return the same promise. */
  load(): Promise<AgentServerState>;
  /** Reads it again (a `POST` answered `401 session_required`): one request however many callers ask at once. */
  refresh(): Promise<AgentServerState>;
  /** A request to a route, after the manifest (which starts the session); a `401 session_required` refreshes once and retries. */
  fetch(feature: AgentServerFeature, init?: RequestInit): Promise<Response>;
  /** Replaces the challenge function (the provider passes its latest prop). */
  setChallenge(challenge: AgentServerChallenge | undefined): void;
}

const LOADING: AgentServerState = { status: "loading" };

/** sessionStorage: the challenge's public part from this tab's last manifest, so the next load answers it up front. */
const challengeKey = (endpoint: string): string => `web-agents:challenge:${endpoint}`;

function remembered(endpoint: string): Record<string, unknown> | undefined {
  try {
    const raw = sessionStorage.getItem(challengeKey(endpoint));
    const value = raw ? (JSON.parse(raw) as unknown) : undefined;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function remember(endpoint: string, value: Record<string, unknown> | undefined): void {
  try {
    if (value) sessionStorage.setItem(challengeKey(endpoint), JSON.stringify(value));
    else sessionStorage.removeItem(challengeKey(endpoint));
  } catch {
    // storage blocked: the challenge runs after the first GET instead of before it
  }
}

/** True for a parsed body that is a version-1 manifest (not a page a dev server answers every path with). */
const isManifest = (body: unknown): body is AgentServerManifest =>
  !!body &&
  typeof body === "object" &&
  (body as { version?: unknown }).version === 1 &&
  typeof (body as { chat?: unknown }).chat === "object";

/** A 401 that means "no session": the one refusal worth reading the manifest again for. */
async function sessionMissing(res: Response): Promise<boolean> {
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { error?: string } | null;
  return body?.error === "session_required";
}

/** The agent server at `endpoint`, read through one manifest `GET`. Nothing is requested until `load()`. */
export function createAgentServerClient(options: AgentServerClientOptions = {}): AgentServerClient {
  const endpoint = (options.endpoint ?? DEFAULT_AGENT_ENDPOINT).replace(/\/+$/, "") || "/";
  const doFetch = (...args: Parameters<typeof fetch>) => (options.fetch ?? globalThis.fetch)(...args);
  let challenge = options.challenge;
  let state: AgentServerState = LOADING;
  let loading: Promise<AgentServerState> | undefined;
  let refreshing: Promise<AgentServerState> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: AgentServerState): AgentServerState => {
    state = next;
    for (const l of listeners) l();
    return next;
  };
  const url = (feature: AgentServerFeature): string => `${endpoint === "/" ? "" : endpoint}/${feature}`;

  /** The challenge's token, or undefined when it threw or gave nothing (said once per failure). */
  const answer = async (publicPart: Record<string, unknown>): Promise<string | undefined> => {
    try {
      const token = await challenge?.(publicPart);
      return typeof token === "string" && token ? token : undefined;
    } catch (err) {
      console.warn(`[webmcp-agents] The session challenge failed: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  };

  const get = (token: string | undefined): Promise<Response> =>
    doFetch(endpoint, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { accept: "application/json", ...(token && { [CHALLENGE_HEADER]: token }) },
    });

  const failed = (reason: "missing" | "unreachable", why: string): AgentServerState => {
    const message = `Could not read the agent server's manifest at ${endpoint}: ${why}.`;
    // a default path with nothing there is an app without an agent server, not a mistake
    if (reason === "unreachable" || options.explicit) console.warn(`[webmcp-agents] ${message} Server features are off.`);
    return set({ status: "error", reason, message });
  };

  const read = async (): Promise<AgentServerState> => {
    // ---------- 1. a challenge known from this tab's last manifest is answered before the GET ----------
    const known = challenge ? remembered(endpoint) : undefined;
    let token = known ? await answer(known) : undefined;
    let res: Response;
    try {
      res = await get(token);
    } catch (err) {
      return failed("unreachable", err instanceof Error ? err.message : String(err));
    }
    if (!res.ok) return failed(res.status === 404 || res.status === 405 ? "missing" : "unreachable", `HTTP ${res.status}`);
    const body = (await res.json().catch(() => null)) as unknown;
    if (!isManifest(body)) return failed("missing", "the answer is not a manifest");

    // ---------- 2. a challenge the GET did not answer: run it now, and GET again with its token ----------
    const required = body.session?.challenge;
    remember(endpoint, required);
    if (required && !token) {
      if (!challenge) {
        console.error(
          `[webmcp-agents] The agent server at ${endpoint} asks for a session challenge: pass <WebAgentsProvider challenge={…}> (it receives ${JSON.stringify(Object.keys(required))}).`,
        );
        return set({ status: "ready", manifest: body, session: "challenge-missing" });
      }
      token = await answer(required);
      if (!token) return set({ status: "ready", manifest: body, session: "challenge-failed" });
      try {
        await get(token);
      } catch (err) {
        return failed("unreachable", err instanceof Error ? err.message : String(err));
      }
    }
    return set({ status: "ready", manifest: body });
  };

  const load = (): Promise<AgentServerState> => (loading ??= read());

  const refresh = (): Promise<AgentServerState> => {
    refreshing ??= (async () => {
      await loading?.catch(() => {});
      try {
        return await read();
      } finally {
        refreshing = undefined;
      }
    })();
    return refreshing;
  };

  return {
    endpoint,
    explicit: options.explicit ?? false,
    url,
    state: () => state,
    manifest: () => (state.status === "ready" ? state.manifest : undefined),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
    refresh,
    async fetch(feature, init = {}) {
      await load();
      const send = () => doFetch(url(feature), { credentials: "same-origin", ...init });
      const res = await send();
      if (res.status !== 401 || !(await sessionMissing(res))) return res;
      await refresh();
      return send();
    },
    setChallenge(next) {
      challenge = next;
    },
  };
}

// ---------- the page's current agent server: for code outside React (voice engines, the telemetry relay) ----------

/** On `globalThis`, so every copy of the package (a dist and a source build) shares one list. */
const SLOT = Symbol.for("web-agents.agent-server");
type Slot = { [SLOT]?: AgentServerClient[] };

/**
 * Makes `client` the page's current agent server until the returned function is called. The latest one provided
 * wins; removing it puts back the one before.
 */
export function provideAgentServer(client: AgentServerClient): () => void {
  const g = globalThis as Slot;
  g[SLOT] ??= [];
  const list = g[SLOT];
  list.push(client);
  return () => {
    const at = list.lastIndexOf(client);
    if (at !== -1) list.splice(at, 1);
  };
}

/** The agent server the page's provider set up, or undefined (no provider, or one with `endpoint={false}`). */
export function currentAgentServer(): AgentServerClient | undefined {
  return (globalThis as Slot)[SLOT]?.at(-1);
}

const DEFAULT_SLOT = Symbol.for("web-agents.agent-server.default");

/**
 * The agent server at the default path, shared by the page: what a chat with `model` uses when no provider is above
 * it. Created (and its manifest read) on first use.
 */
export function defaultAgentServer(): AgentServerClient {
  const g = globalThis as { [DEFAULT_SLOT]?: AgentServerClient };
  g[DEFAULT_SLOT] ??= createAgentServerClient();
  return g[DEFAULT_SLOT];
}
