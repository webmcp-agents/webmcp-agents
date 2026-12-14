/**
 * Node's `(req, res)` ⇄ the web's `Request` / `Response`: what `toNodeHandler` mounts the agent server with in Express,
 * Fastify or NestJS, and what the Vite plugins serve through in `vite dev` (one bridge for both, D16).
 *
 *   app.use("/api/agents", toNodeHandler(agents));                               // Express
 *
 * No `node:` import: the types are structural, the request body is read through the request's async iterator, and the
 * response is written chunk by chunk with `write` and `drain`. So `/server` stays loadable on edge runtimes, which never
 * call this.
 */

/** The part of Node's `IncomingMessage` the bridge reads (Express's and Fastify's raw request are one). */
export interface NodeRequestLike extends AsyncIterable<Uint8Array | string> {
  method?: string;
  /** The path and query; Connect and Express strip a mount path from it. */
  url?: string;
  /** Express's full original URL, mount path included. */
  originalUrl?: string;
  headers: Record<string, string | string[] | undefined>;
  /** A body a framework's parser already read (`express.json()`): re-serialized, since the stream is spent. */
  body?: unknown;
  /** True once the body stream was read to its end (by a parser, before the bridge). */
  readableEnded?: boolean;
  /** The socket: a TLS one (`encrypted`) makes the URL `https`. */
  socket?: unknown;
}

/** The part of Node's `ServerResponse` the bridge writes. */
export interface NodeResponseLike {
  statusCode: number;
  readonly headersSent: boolean;
  readonly writableEnded?: boolean;
  readonly writableFinished?: boolean;
  readonly destroyed?: boolean;
  setHeader(name: string, value: string | string[]): unknown;
  flushHeaders?(): void;
  write(chunk: Uint8Array): boolean;
  end(): unknown;
  on(event: "close", listener: () => void): unknown;
  once(event: "drain" | "close", listener: () => void): unknown;
  off?(event: "drain" | "close", listener: () => void): unknown;
}

/** A Node request handler: Express passes `next`, which is never called (every route is the server's). */
export type NodeHandler = (req: NodeRequestLike, res: NodeResponseLike, next?: (err?: unknown) => void) => Promise<void>;

/** Anything with a fetch-style entry: the agent server, or a plain handler. */
type FetchTarget = { fetch(req: Request, ...host: unknown[]): Promise<Response> } | ((req: Request) => Promise<Response>);

const first = (value: string | string[] | undefined): string | undefined =>
  (Array.isArray(value) ? value[0] : value)?.split(",")[0]?.trim() || undefined;

/**
 * The request's full URL. The scheme and host come from `X-Forwarded-Proto` / `X-Forwarded-Host` when a proxy set them
 * (a TLS-terminating proxy, else the server's same-origin checks would compare `https` with `http`), else from the
 * socket and `Host`.
 */
export function nodeRequestUrl(req: NodeRequestLike): string {
  const proto =
    first(req.headers["x-forwarded-proto"]) ?? ((req.socket as { encrypted?: boolean } | null | undefined)?.encrypted ? "https" : "http");
  const host = first(req.headers["x-forwarded-host"]) ?? first(req.headers.host) ?? "localhost";
  return new URL(req.originalUrl ?? req.url ?? "/", `${proto}://${host}`).href;
}

/** The parsed body as bytes again: JSON for an object, the bytes or text as they are. */
function reserialize(body: unknown): BodyInit {
  if (typeof body === "string" || body instanceof Uint8Array) return body as BodyInit;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  return JSON.stringify(body);
}

/** The request's body as a web stream, read from Node's async iterator only when the server reads it. */
function bodyStream(req: NodeRequestLike): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let iterator: AsyncIterator<Uint8Array | string> | undefined;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      iterator ??= req[Symbol.asyncIterator]();
      const { value, done } = await iterator.next();
      if (done) controller.close();
      else controller.enqueue(typeof value === "string" ? encoder.encode(value) : value);
    },
    async cancel() {
      await iterator?.return?.();
    },
  });
}

/**
 * A web Request for a Node request. `url` defaults to {@link nodeRequestUrl}. Its signal aborts when the response
 * closes before it finished (the browser went away: Stop, a navigation), so the model call stops too. A body a
 * framework already parsed (`req.body` set and the stream read) is re-serialized; otherwise the stream is passed on.
 */
export function toWebRequest(req: NodeRequestLike, res: NodeResponseLike, url: string = nodeRequestUrl(req)): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    // HTTP/2 pseudo-headers (`:path`) are not headers to a web Request
    if (key.startsWith(":")) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });
  const method = req.method ?? "GET";
  if (method === "GET" || method === "HEAD") return new Request(url, { method, headers, signal: controller.signal });
  // a parser ran first (its stream is spent): send what it read; an untouched stream wins over a stub `{}` a parser
  // that skipped this content type left behind
  const parsed = req.body !== undefined && req.readableEnded === true;
  if (parsed) {
    headers.delete("content-length");
    headers.delete("transfer-encoding");
    return new Request(url, { method, headers, signal: controller.signal, body: reserialize(req.body) });
  }
  return new Request(url, { method, headers, signal: controller.signal, body: bodyStream(req), duplex: "half" } as RequestInit);
}

/** Write a web Response to a Node response: status, headers (one `Set-Cookie` per cookie), then the body chunk by chunk. */
export async function sendWebResponse(res: NodeResponseLike, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== "set-cookie") res.setHeader(key, value);
  });
  // one header per cookie (forEach would join them)
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader("set-cookie", cookies);
  if (!response.body) {
    res.end();
    return;
  }
  // the headers go now, so a stream's first event is not held back by them
  res.flushHeaders?.();
  const reader = response.body.getReader();
  let closed = false;
  const onClose = () => {
    closed = true;
  };
  res.once("close", onClose);
  try {
    for (;;) {
      if (closed || res.destroyed) {
        await reader.cancel().catch(() => {});
        return;
      }
      const { value, done } = await reader.read();
      if (done) break;
      // backpressure: wait for the socket to drain (or close) before the next chunk
      if (!res.write(value)) {
        await new Promise<void>((resolve) => {
          const go = () => {
            res.off?.("drain", go);
            res.off?.("close", go);
            resolve();
          };
          res.once("drain", go);
          res.once("close", go);
        });
      }
    }
    if (!res.writableEnded) res.end();
  } finally {
    res.off?.("close", onClose);
    reader.releaseLock();
  }
}

/**
 * The server as a Node `(req, res)` handler, for Express, Fastify and NestJS (R-SRV-6). Every route is served wherever
 * it is mounted (the base path is the request's), responses stream as they are produced, and a body a JSON parser
 * already read is used as it is.
 *
 * @example
 * // Express: every route under the mount (`app.all("/api/agents/*")` in Express 4)
 * app.use("/api/agents", toNodeHandler(agents));
 * // Fastify: the raw request, untouched by Fastify's parsers, and Fastify told not to answer
 * fastify.register(async (scope) => {
 *   scope.removeAllContentTypeParsers();
 *   scope.addContentTypeParser("*", (_req, _payload, done) => done(null));
 *   scope.all("/api/agents/*", (req, reply) => { reply.hijack(); return handler(req.raw, reply.raw); });
 * });
 */
export function toNodeHandler(server: FetchTarget): NodeHandler {
  const fetch = typeof server === "function" ? server : (req: Request) => server.fetch(req);
  return async (req, res) => {
    try {
      await sendWebResponse(res, await fetch(toWebRequest(req, res)));
    } catch (err) {
      // the server answers its own failures: this is the bridge's (a socket gone mid-stream), message only
      console.error(`[webmcp-agents] the Node bridge failed: ${String((err as Error)?.message ?? err)}`);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end();
      } else if (!res.writableEnded) res.end();
    }
  };
}
