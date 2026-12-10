import {
  createChatHandler,
  skillsFrom,
} from "@webmcp-agents/chat/server";

import { agents } from "@/agents";

// skills/<name>/SKILL.md, read once when the handler is created:
// a skill without a description, or with a bad name, throws here.
const skills = skillsFrom("skills");

const handler = createChatHandler({ agents, skills });

export const GET = handler;
export const POST = handler;
