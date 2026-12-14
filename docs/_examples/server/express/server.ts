import { toNodeHandler } from "@webmcp-agents/chat/server";
import express from "express";

import { server } from "../lib/agent-server";

const app = express();

// Every route under the mount, before any body parser: the server
// reads the body itself (one express.json() already read is sent on
// as it is). Express 4: app.all("/api/agents/*", …).
app.use("/api/agents", toNodeHandler(server));

app.use(express.json());
app.listen(3000);
