// scripts/setup-elevenlabs.ts: run once, and again after upgrading.
//   ELEVENLABS_API_KEY=… ELEVENLABS_AGENT_ID=… \
//     node scripts/setup-elevenlabs.ts
import { setupElevenLabsAgent } from "@webmcp-agents/chat/server";

const agentId = process.env.ELEVENLABS_AGENT_ID;
if (!agentId)
  throw new Error("Set ELEVENLABS_AGENT_ID to your agent's id.");

const result = await setupElevenLabsAgent({ agentId });
for (const tool of result.tools)
  console.log(`${tool.name} (${tool.id}): ${tool.action}`);
console.log(
  result.attached
    ? "Attached to the agent."
    : "The agent already had both tools.",
);
