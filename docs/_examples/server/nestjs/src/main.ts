import { NestFactory } from "@nestjs/core";
import { toNodeHandler } from "@webmcp-agents/chat/server";

import { server } from "../../lib/agent-server";
import { AppModule } from "./app.module";

const app = await NestFactory.create(AppModule);

// Express middleware on Nest's default platform: every route under
// /api/agents is the server's. A body Nest's JSON parser already
// read is sent on as it is.
app.use("/api/agents", toNodeHandler(server));

await app.listen(3000);
