/**
 * @webmcp-agents/server/vite: serve the agent server from `vite dev`, so the chat works locally without a separate
 * server. Keys are read from `.env` files server-side (never a VITE_-prefixed variable: those are shipped to the
 * browser).
 *
 *   plugins: [react(), webMCPAgents({ entry: "./api/agents/[...path].ts" })]   // the production server file, as it is
 */
import { randomBytes } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { loadEnv } from "vite";
import { DEFAULT_MAX_OUTPUT_TOKENS } from "../handler";
import { checkModel, maskProviderKeys, reportModelCheck } from "../models";
import { SERVER_DEV_INFO, type ServerDevInfo } from "../agent-server";
import { sendWebResponse, toWebRequest } from "../node-bridge";
import { mountPathOf } from "./mount-path";

/** A `VITE_` variable Vite would ship to the browser, named like a secret. */
const LEAKY = /^VITE_.*(_API_KEY|_SECRET|_TOKEN)$/;

/** Throws when a `VITE_*` variable is named like a secret: Vite would inline it into the browser bundle. */
function refuseLeakyEnv(loaded: Record<string, string>): void {
  const leaking = Object.keys(loaded).filter((key) => LEAKY.test(key));
  if (leaking.length) {
    throw new Error(
      `[web-agents/chat] VITE_* variables ship to the browser: rename ${leaking.join(", ")} and keep it server-side ` +
        `(the server reads keys from the server env, e.g. ANTHROPIC_API_KEY).`,
    );
  }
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
      refuseLeakyEnv(loaded);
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
