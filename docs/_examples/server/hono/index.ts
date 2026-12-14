import { Hono } from "hono";

import { server } from "../lib/agent-server";

const app = new Hono();

// The manifest at /api/agents, every feature below it. Hono hands
// over the web Request as it came.
app.all("/api/agents", (c) => server.fetch(c.req.raw));
app.all("/api/agents/*", (c) => server.fetch(c.req.raw));

export default app;
