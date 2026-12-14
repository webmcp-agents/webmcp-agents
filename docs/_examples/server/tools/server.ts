import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { support } from "./agents";
import { checkStock } from "./check-stock";
import { refundOrder } from "./refund-order";

export const server = createWebMCPAgentServer({
  agents: [support],
  tools: [checkStock, refundOrder],
});
