import { server } from "../lib/agent-server";

// A route's handler is a (Request) => Response: the server's fetch,
// at the base path and under it.
Bun.serve({
  port: 3000,
  routes: {
    "/api/agents": server.fetch,
    "/api/agents/*": server.fetch,
  },
});
