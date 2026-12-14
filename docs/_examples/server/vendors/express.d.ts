// A stand-in for
// express (5)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
import type { IncomingMessage, ServerResponse } from "node:http";

type Middleware = (
  req: IncomingMessage & { originalUrl?: string; body?: unknown },
  res: ServerResponse,
  next?: (err?: unknown) => void,
) => unknown;
interface Application {
  use(path: string, handler: Middleware): this;
  use(handler: Middleware): this;
  listen(port: number, callback?: () => void): unknown;
}
declare function express(): Application;
declare namespace express {
  function json(): Middleware;
}
export default express;
