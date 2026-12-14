/**
 * One chat route for these tests: the agent server on a scripted model, sessions off, with the layer as its
 * `telemetry`. Returns its `fetch`, which takes `chatRequest(…)` (its URL is the server's `/api/agents/chat`).
 */
import { type AgentServerOptions, createWebMCPAgentServer } from "@webmcp-agents/server";
import type { mockModel } from "@webmcp-agents/server/testing";
import type { Observability } from "../../../server/src/observability";

/** Options for {@link chatServer}: the model, the layer, and any other agent server option (`tools`, `guard`…). */
export interface ChatServerOptions extends Omit<AgentServerOptions, "models" | "session" | "telemetry"> {
  model: ReturnType<typeof mockModel>;
  observability: Observability;
}

/** The agent server's `fetch`, on `model`, exporting through `observability`. */
export function chatServer({ model, observability, ...options }: ChatServerOptions): (req: Request) => Promise<Response> {
  const server = createWebMCPAgentServer({ env: {}, ...options, models: { default: model }, session: false, telemetry: observability });
  return (req) => Promise.resolve(server.fetch(req));
}
