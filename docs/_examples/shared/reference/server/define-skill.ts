import {
  createWebMCPAgentServer,
  defineSkill,
} from "@webmcp-agents/server";

// No file system (an edge function): the same skill, inline.
const sizing = defineSkill({
  name: "sizing",
  description:
    "Sizing: how Field Store sizes run and how to pick one. " +
    "Load it before recommending a size.",
  content: [
    "Field Store sizes run small: suggest one size up.",
    "Ask for height and usual size before you recommend.",
    "The full chart is in references/chart.md.",
  ].join("\n"),
  files: {
    "references/chart.md":
      "| Size | Chest (cm) |\n|---|---|\n| S | 88 |",
  },
});

export const server = createWebMCPAgentServer({
  skills: [sizing],
});
