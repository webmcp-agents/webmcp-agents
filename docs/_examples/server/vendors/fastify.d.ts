// A stand-in for
// fastify (5)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
import type { IncomingMessage, ServerResponse } from "node:http";

interface FastifyRequest {
  raw: IncomingMessage;
}
interface FastifyReply {
  raw: ServerResponse;
  hijack(): FastifyReply;
}
type Done = (err: Error | null, body?: unknown) => void;
interface FastifyInstance {
  register(plugin: (scope: FastifyInstance) => Promise<void>): this;
  removeAllContentTypeParsers(): void;
  addContentTypeParser(
    type: string,
    parser: (req: FastifyRequest, payload: unknown, done: Done) => void,
  ): void;
  all(
    path: string,
    handler: (req: FastifyRequest, reply: FastifyReply) => unknown,
  ): this;
  listen(options: { port: number }): Promise<string>;
}
declare function Fastify(options?: {
  logger?: boolean;
}): FastifyInstance;
export default Fastify;
