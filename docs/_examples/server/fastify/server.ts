import { toNodeHandler } from "@webmcp-agents/chat/server";
import Fastify from "fastify";

import { server } from "../lib/agent-server";

const app = Fastify();
const handler = toNodeHandler(server);

// A scope of its own, so its parsers change nothing elsewhere: the
// body stays unread for the server, and Fastify sends no reply.
app.register(async (scope) => {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser("*", (_req, _payload, done) => {
    done(null);
  });
  for (const path of ["/api/agents", "/api/agents/*"]) {
    scope.all(path, (req, reply) => {
      reply.hijack();
      return handler(req.raw, reply.raw);
    });
  }
});

await app.listen({ port: 3000 });
