import {
  createAgentServerClient,
  provideAgentServer,
} from "@webmcp-agents/core/agent-server";

// The agent server at /assistant, for a chat or voice engine of
// your own. Nothing is requested until load().
const server = createAgentServerClient({ endpoint: "/assistant" });

// Code outside React (voice engines, the telemetry relay) finds
// it through currentAgentServer() while it is provided.
export const release = provideAgentServer(server);

// Read the manifest once; it starts the session.
const state = await server.load();
if (state.status === "ready" && state.manifest.speech.enabled) {
  // Each route's request carries the session, and a 401
  // session_required reads the manifest again and retries once.
  const res = await server.fetch("speech", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Your order is placed." }),
  });
  console.log(res.status);
}
