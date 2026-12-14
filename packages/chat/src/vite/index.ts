/**
 * @webmcp-agents/chat/vite: serve the agent server from `vite dev`, so the chat works locally without a separate
 * server. Keys are read from `.env` files server-side (never a VITE_-prefixed variable: those are shipped to the
 * browser).
 *
 *   plugins: [react(), webMCPAgents({ entry: "./api/agents/[...path].ts" })]   // the production server file, as it is
 *   plugins: [react(), webAgentsChatDev()]                                     // the 0.x `/api/chat` endpoints
 */
import { randomBytes } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { loadEnv } from "vite";
import { flattenWebAgents, type WebAgent } from "../agent";
import type { AllowedTool } from "../server/allowlist";
import { createChatHandler, DEFAULT_MAX_OUTPUT_TOKENS, DEFAULT_MODEL } from "../server/handler";
import { checkModel, maskProviderKeys, reportModelCheck } from "../server/models";
import type { ChatSessionOptions } from "../server/session";
import type { SkillSources } from "../server/skills/registry";
import { createElevenLabsHandler, type ElevenLabsHandlerOptions } from "../server/elevenlabs-handler";
import { createRealtimeHandler, type RealtimeHandlerOptions } from "../server/realtime-handler";
import { createSpeechHandler, type SpeechHandlerOptions } from "../server/speech-handler";
import { createTranscriptionHandler, type TranscriptionHandlerOptions } from "../server/transcription-handler";
import { SERVER_DEV_INFO, type ServerDevInfo } from "../server/agent-server";
import { sendWebResponse, toWebRequest } from "../server/node-bridge";

/** Options for `webAgentsChatDev`. */
export interface WebAgentsChatDevOptions {
  /** Mount path. Default "/api/chat". */
  path?: string;
  /** The handler to serve. Default `createChatHandler({ env })` with the env read from the project's .env files. */
  handler?: (req: Request) => Promise<Response>;
  /**
   * Refuse to start when a `VITE_*` variable looks like a secret (`*_API_KEY`, `*_SECRET`, `*_TOKEN`): Vite inlines
   * every `VITE_` variable into the browser bundle. Default true.
   */
  secretGuard?: boolean;
  /**
   * The page's agents (`defineWebAgent`), for the default handler: the same list the page passes to `<AgentChat>`.
   * With agents, a request must name one (`requireAgent`), as in production.
   */
  agents?: readonly WebAgent[];
  /** The tools the page may offer the model, for the default handler (`createChatHandler({ tools })`). Default: all. */
  tools?: readonly AllowedTool[];
  /**
   * Chat sessions for the default handler (`createChatHandler({ session })`), so dev runs the production path. The
   * secret is WEB_AGENTS_SESSION_SECRET from the .env files, else a random one per dev server. With
   * TURNSTILE_SECRET_KEY there, a session needs a solved Turnstile challenge (`turnstile` on). Default on; `false` off.
   */
  session?: false | ChatSessionOptions;
  /**
   * Which variables from the `.env` files (and `process.env`) reach the default handler. Default: every `*_API_KEY`,
   * `AI_GATEWAY_*`, `VERCEL_OIDC_TOKEN`, `WEB_AGENTS_*` and `TURNSTILE_SECRET_KEY`.
   */
  envKeys?: (key: string) => boolean;
  /**
   * The agent skills, for the default handler (`createChatHandler({ skills })`): pass the same list as the production
   * handler, so `vite dev` lists and loads the same skills. Checked when the dev server starts. Default none.
   */
  skills?: SkillSources;
  /**
   * Where the dictation endpoint is served (`createTranscriptionHandler`, what `createCloudTranscriber` posts to).
   * Its provider key comes from the same .env files as the chat's. Default `"/api/transcribe"`; `false` serves none.
   */
  transcriptionPath?: string | false;
  /** Options for that endpoint (`model`, `maxDurationMs`, `guard`…). Default: the handler's, with the .env files' env. */
  transcription?: TranscriptionHandlerOptions;
  /**
   * Where read-aloud's speech endpoint is served (`createSpeechHandler`, what `createCloudSpeaker` posts to). Its
   * provider key comes from the same .env files as the chat's. Default `"/api/speech"`; `false` serves none.
   */
  speechPath?: string | false;
  /** Options for that endpoint (`model`, `voice`, `maxChars`, `guard`…). Default: the handler's, with the .env files' env. */
  speech?: SpeechHandlerOptions;
  /**
   * Where voice mode's realtime endpoint is served (`createRealtimeHandler`, what `createRealtimeVoice` asks for a
   * session credential). It gets the same `agents` and `tools` as the chat, and its provider key comes from the same
   * .env files. Default `"/api/realtime"`; `false` serves none.
   */
  realtimePath?: string | false;
  /** Options for that endpoint (`model`, `voice`, `maxDurationMs`, `guard`…). Default: the handler's, with the .env files' env. */
  realtime?: RealtimeHandlerOptions;
  /**
   * Where voice mode's ElevenLabs endpoint is served (`createElevenLabsHandler`, what `createElevenLabsVoice` asks for a
   * conversation token). Served only when an agent id is known (`elevenlabs.agentId` or `ELEVENLABS_AGENT_ID` in the
   * .env files); `ELEVENLABS_API_KEY` comes from the same files. Default `"/api/elevenlabs"`; `false` serves none.
   */
  elevenlabsPath?: string | false;
  /** Options for that endpoint (`agentId`, `maxDurationMs`, `guard`…). Default: the chat's `tools`, the .env files' env. */
  elevenlabs?: Partial<ElevenLabsHandlerOptions>;
}

/** The server-side variables the handler reads: provider keys, the gateway's, and the WEB_AGENTS_* settings. */
const SERVER_ENV = /^(.*_API_KEY|AI_GATEWAY_.*|VERCEL_OIDC_TOKEN|WEB_AGENTS_.*|TURNSTILE_SECRET_KEY|ELEVENLABS_AGENT_ID)$/;

/** A `VITE_` variable Vite would ship to the browser, named like a secret. */
const LEAKY = /^VITE_.*(_API_KEY|_SECRET|_TOKEN)$/;

/** Throws when a `VITE_*` variable is named like a secret: Vite would inline it into the browser bundle. */
function refuseLeakyEnv(loaded: Record<string, string>, hint: string): void {
  const leaking = Object.keys(loaded).filter((key) => LEAKY.test(key));
  if (leaking.length) {
    throw new Error(
      `[web-agents/chat] VITE_* variables ship to the browser: rename ${leaking.join(", ")} and keep it server-side ` +
        `(the server reads keys from the server env, e.g. ANTHROPIC_API_KEY).${hint}`,
    );
  }
}

/** A Vite plugin that serves the chat endpoint during `vite dev` (`apply: "serve"`: nothing in builds). */
export function webAgentsChatDev({
  path = "/api/chat",
  handler,
  secretGuard = true,
  agents,
  tools,
  session = {},
  envKeys = (key) => SERVER_ENV.test(key),
  skills,
  transcriptionPath = "/api/transcribe",
  transcription,
  speechPath = "/api/speech",
  speech,
  realtimePath = "/api/realtime",
  realtime,
  elevenlabsPath = "/api/elevenlabs",
  elevenlabs,
}: WebAgentsChatDevOptions = {}): Plugin {
  let serve = handler;
  /** The dictation endpoint: on in dev whatever the chat handler is, as the production route would be. */
  let transcribe: ((req: Request) => Promise<Response>) | undefined;
  /** Read-aloud's speech endpoint, on in dev the same way. */
  let speak: ((req: Request) => Promise<Response>) | undefined;
  /** Voice mode's realtime endpoint, on in dev the same way. */
  let converse: ((req: Request) => Promise<Response>) | undefined;
  /** Voice mode's ElevenLabs endpoint, on in dev when an agent id is known. */
  let elevenlabsToken: ((req: Request) => Promise<Response>) | undefined;
  /** The env the default handler reads; unset with a custom `handler` (its model is its own business). */
  let served: Record<string, string | undefined> | undefined;
  return {
    name: "web-agents-chat-dev",
    apply: "serve",
    configResolved(config) {
      // "" prefix: load every variable, then keep only ours, in a private object (process.env stays untouched).
      const loaded = loadEnv(config.mode, config.envDir || config.root, "");
      if (secretGuard) refuseLeakyEnv(loaded, " Pass `secretGuard: false` to allow it.");
      const env: Record<string, string | undefined> = {};
      for (const key of new Set([...Object.keys(loaded), ...Object.keys(process.env)])) {
        if (envKeys(key)) env[key] = loaded[key] ?? process.env[key];
      }
      if (transcriptionPath) transcribe = createTranscriptionHandler({ env, ...transcription }) as (req: Request) => Promise<Response>;
      if (speechPath) speak = createSpeechHandler({ env, ...speech }) as (req: Request) => Promise<Response>;
      // the same agents and tools as the chat: the instructions and the allowlist are the server's in dev too
      if (realtimePath)
        converse = createRealtimeHandler({
          env,
          ...(agents && { agents }),
          ...(tools && { tools }),
          requireAgent: (agents?.length ?? 0) > 0,
          ...realtime,
        }) as (req: Request) => Promise<Response>;
      const elevenlabsAgent = elevenlabs?.agentId ?? env.ELEVENLABS_AGENT_ID?.trim();
      if (elevenlabsPath && elevenlabsAgent)
        elevenlabsToken = createElevenLabsHandler({ env, ...(tools && { tools }), ...elevenlabs, agentId: elevenlabsAgent }) as (
          req: Request,
        ) => Promise<Response>;
      if (serve) return;
      // Turnstile gates new sessions as soon as its secret is in the .env files, as in production
      const sessions = session === false ? false : { turnstile: Boolean(env.TURNSTILE_SECRET_KEY), ...session };
      serve = createChatHandler({ env, agents, tools, skills, session: sessions, requireAgent: (agents?.length ?? 0) > 0 });
      served = env;
    },
    configureServer(server) {
      // the default model and every agent's, against the provider's own list: a warning now beats a 404 mid-chat.
      // In the background: the dev server never waits for a provider, and a failed check prints nothing.
      if (served) {
        const env = served;
        const ids = new Set([env.WEB_AGENTS_MODEL?.trim() || DEFAULT_MODEL]);
        for (const agent of flattenWebAgents(agents ?? []).values()) if (agent.model) ids.add(agent.model.trim());
        for (const id of ids) {
          void checkModel(id, env, { maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS })
            .then((check) =>
              reportModelCheck(id, env, check, (line) =>
                server.config.logger.warn(`[web-agents/chat] ${maskProviderKeys(line, env)}`, { timestamp: true }),
              ),
            )
            .catch(() => {});
        }
      }
      /** Serve `handle` at exactly `at` (Connect matches prefixes: /api/chat-other isn't ours). */
      const mount = (at: string, handle: (req: Request) => Promise<Response>): void => {
        server.middlewares.use(at, (req, res, next) => {
          const original = (req as { originalUrl?: string }).originalUrl ?? req.url ?? at;
          const pathname = original.split("?")[0];
          if (pathname !== at && pathname !== `${at}/`) return next();
          const origin = `http://${req.headers.host ?? "localhost"}`;
          void (async () => {
            try {
              await sendWebResponse(res, await handle(toWebRequest(req, res, new URL(original, origin).href)));
            } catch (err) {
              server.config.logger.error(`[web-agents/chat] ${String((err as Error)?.stack ?? err)}`);
              if (!res.headersSent) {
                res.statusCode = 500;
                res.end();
              }
            }
          })();
        });
      };
      mount(path, (req) => serve!(req));
      if (transcriptionPath && transcribe) mount(transcriptionPath, transcribe);
      if (speechPath && speak) mount(speechPath, speak);
      if (realtimePath && converse) mount(realtimePath, converse);
      if (elevenlabsPath && elevenlabsToken) mount(elevenlabsPath, elevenlabsToken);
    },
  };
}

/** Options for {@link webMCPAgents}: the server file, and nothing else (development serves what production serves). */
export interface WebMCPAgentsOptions {
  /**
   * The production server file, relative to the Vite root: its default export is the `createWebMCPAgentServer(…)`
   * server (or anything with `fetch`). Its location under `api/` is the mount path (`./api/agents/[...path].ts` →
   * `/api/agents`); a file outside `api/` is mounted at `/api/agents`.
   *
   * @example
   * webMCPAgents({ entry: "./api/agents/[...path].ts" })
   */
  entry: string;
}

/** Where a server file serves, from its path: the folders from `api/` on, without route-pattern segments. */
export function mountPathOf(entry: string): string {
  const segments = entry
    .replace(/\\/g, "/")
    .replace(/\.[cm]?[jt]sx?$/, "")
    .split("/")
    .filter((s) => s && s !== ".");
  const at = segments.lastIndexOf("api");
  if (at === -1) return "/api/agents";
  // `[...path]`, `[[...parts]]`, `index`, `route`: the file's own name says how it matches, not where
  const kept = segments.slice(at).filter((s) => !/^\[.*\]$/.test(s) && s !== "index" && s !== "route");
  return `/${kept.join("/")}`;
}

/** A loaded server file's request handler: the default export's `fetch`, a default function, or a `GET` / `POST` pair. */
function handlerOf(mod: Record<string, unknown>, entry: string): (req: Request) => Promise<Response> {
  const main = mod.default as { fetch?: unknown } | ((req: Request) => Promise<Response>) | undefined;
  if (main && typeof (main as { fetch?: unknown }).fetch === "function") {
    const server = main as { fetch(req: Request): Promise<Response> };
    return (req) => server.fetch(req);
  }
  if (typeof main === "function") return main as (req: Request) => Promise<Response>;
  const byMethod = (req: Request) => mod[req.method] as ((req: Request) => Promise<Response>) | undefined;
  if (typeof mod.GET === "function" || typeof mod.POST === "function") {
    return async (req) => {
      const handle = byMethod(req);
      return handle ? handle(req) : new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405 });
    };
  }
  throw new TypeError(
    `[webmcp-agents] ${entry} has no server to serve: export default createWebMCPAgentServer({ … }) (or export GET and POST).`,
  );
}

/**
 * Serve the production server file in `vite dev`, on the dev server's own origin (R-SRV-11): the same agents, tools,
 * skills and models as the deployed endpoint, because it is the same file. It is loaded with Vite's SSR loader on every
 * request, so an edit to it, or to anything it imports, is live on the next request without a restart.
 *
 * Keys come from the project's `.env` files, server-side only: every variable not prefixed `VITE_` is put in this
 * process's `process.env` (one already set there wins), which is where the server file reads them, as in production.
 * The dev server refuses to start when a `VITE_*` variable is named like a secret. Without `WEB_AGENTS_SESSION_SECRET`,
 * a random one is set for the dev process, so sessions survive an edit of the server file. When the dev server is up,
 * the server's models are checked against their providers' lists (a warning, never a refusal).
 *
 * @example
 * // vite.config.ts
 * plugins: [react(), webMCPAgents({ entry: "./api/agents/[...path].ts" })]
 */
export function webMCPAgents(options: WebMCPAgentsOptions): Plugin {
  if (!options || typeof options.entry !== "string" || !options.entry.trim()) {
    throw new TypeError('[webmcp-agents] webMCPAgents needs the server file: webMCPAgents({ entry: "./api/agents/[...path].ts" }).');
  }
  let root = process.cwd();
  let file = "";
  let at = mountPathOf(options.entry);
  return {
    name: "webmcp-agents",
    apply: "serve",
    configResolved(config) {
      root = config.root;
      file = isAbsolute(options.entry) ? options.entry : resolve(root, options.entry);
      at = mountPathOf(relative(root, file));
      const loaded = loadEnv(config.mode, config.envDir || config.root, "");
      refuseLeakyEnv(loaded, "");
      // server-side only: what the server file reads, as it would on the host (the process's own values win)
      for (const [key, value] of Object.entries(loaded)) {
        if (!key.startsWith("VITE_") && process.env[key] === undefined) process.env[key] = value;
      }
      process.env.WEB_AGENTS_SESSION_SECRET ??= randomBytes(32).toString("hex");
    },
    configureServer(server) {
      const log = server.config.logger;
      const load = async () => handlerOf(await server.ssrLoadModule(file), options.entry);
      // the model check, once the dev server listens: in the background, a failed check prints nothing
      server.httpServer?.once("listening", () => {
        void server
          .ssrLoadModule(file)
          .then((mod) => checkModels(mod, log))
          .catch((err: unknown) => log.error(`[webmcp-agents] ${options.entry} failed to load: ${String((err as Error)?.message ?? err)}`));
      });
      server.middlewares.use(at, (req, res, next) => {
        const original = (req as { originalUrl?: string }).originalUrl ?? req.url ?? at;
        const pathname = original.split("?")[0]!;
        // Connect matches prefixes: /api/agents-other is not ours
        if (pathname !== at && !pathname.startsWith(`${at}/`)) return next();
        void (async () => {
          try {
            const handle = await load();
            await sendWebResponse(
              res,
              await handle(toWebRequest(req, res, new URL(original, `http://${req.headers.host ?? "localhost"}`).href)),
            );
          } catch (err) {
            if (err instanceof Error) server.ssrFixStacktrace(err);
            log.error(`[webmcp-agents] ${String((err as Error)?.stack ?? err)}`);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.end();
            }
          }
        })();
      });
    },
  };
}

/** Each model the loaded server runs, against its provider's list: a warning now beats a 404 mid-chat (R-MODEL-14). */
function checkModels(mod: Record<string, unknown>, logger: ViteDevServer["config"]["logger"]): void {
  const info = (mod.default as Record<symbol, ServerDevInfo | undefined> | undefined)?.[SERVER_DEV_INFO];
  if (!info) return;
  for (const id of info.modelIds) {
    void checkModel(id, info.env, { maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS })
      .then((check) =>
        reportModelCheck(id, info.env, check, (line) =>
          logger.warn(`[webmcp-agents] ${maskProviderKeys(line, info.env)}`, { timestamp: true }),
        ),
      )
      .catch(() => {});
  }
}
