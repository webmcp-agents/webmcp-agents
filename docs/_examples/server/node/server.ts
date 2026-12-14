import { createServer } from "node:http";
import { toNodeHandler } from "@webmcp-agents/chat/server";

import { server } from "../lib/agent-server.ts";

const handler = toNodeHandler(server);

// The agent server as a process of its own, for `vite dev`:
// node --watch --env-file=.env.local server.ts
createServer((req, res) => {
  if (req.url?.startsWith("/api/agents")) return handler(req, res);
  res.statusCode = 404;
  res.end();
}).listen(3001);
