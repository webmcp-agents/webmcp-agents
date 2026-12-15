// A stand-in for
// @nestjs/core (11, on @nestjs/platform-express)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
import type { IncomingMessage, ServerResponse } from "node:http";

type Middleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: (err?: unknown) => void,
) => unknown;
interface INestApplication {
  use(path: string, handler: Middleware): this;
  listen(port: number): Promise<unknown>;
}
export declare const NestFactory: {
  create(module: unknown): Promise<INestApplication>;
};
