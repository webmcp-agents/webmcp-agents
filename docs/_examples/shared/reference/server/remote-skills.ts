import {
  createWebMCPAgentServer,
  remoteSkills,
} from "@webmcp-agents/server";

// The skills docs.fieldstore.example publishes at
// /.well-known/agent-skills/index.json, each checked against the
// digest the index gives. `only` names the ones to take, so agents
// can name them before the index is read.
const published = remoteSkills("https://docs.fieldstore.example", {
  only: ["returns-policy", "shipping"],
});

export const server = createWebMCPAgentServer({
  skills: [published],
});
