import {
  createChatHandler,
  skillsFrom,
} from "@webmcp-agents/chat/server";

import { support } from "./support-agent";

const handler = createChatHandler({
  agents: [support],
  // skills/returns-policy/SKILL.md (and its references/ folder)
  skills: skillsFrom("skills"),
});

export const GET = handler;
export const POST = handler;
