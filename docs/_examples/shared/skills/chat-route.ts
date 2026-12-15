import {
  createWebMCPAgentServer,
  skillsFrom,
} from "@webmcp-agents/server";

import { support } from "./support-agent";

export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  agents: [support],
  // skills/returns-policy/SKILL.md (and its references/ folder)
  skills: skillsFrom("skills"),
});
