import { server } from "../lib/agent-server";

const BASE = "/api/agents";

// Deno 2 has process.env: run with --allow-env --allow-net.
Deno.serve((req) => {
  const { pathname } = new URL(req.url);
  if (pathname === BASE || pathname.startsWith(`${BASE}/`)) {
    return server.fetch(req);
  }
  return new Response("Not found", { status: 404 });
});
