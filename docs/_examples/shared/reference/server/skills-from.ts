import {
  createWebMCPAgentServer,
  skillsFrom,
} from "@webmcp-agents/server";

import { agents } from "@/agents";

// skills/<name>/SKILL.md, read once when the server is created:
// a skill without a description, or with a bad name, throws here.
const skills = skillsFrom("skills");

export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  agents,
  skills,
});
