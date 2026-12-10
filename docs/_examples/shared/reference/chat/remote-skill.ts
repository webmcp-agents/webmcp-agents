import {
  createChatHandler,
  remoteSkill,
} from "@webmcp-agents/chat/server";

// Fetched by the server on first use, kept in memory, revalidated in
// the background. The pin refuses a file that changed: the server
// logs the digest to paste the first time it fetches an unpinned one.
const returns = remoteSkill(
  "https://skills.fieldstore.example/returns-policy/SKILL.md",
  {
    integrity: "sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=",
    revalidate: 3600, // seconds
  },
);

export const handler = createChatHandler({ skills: [returns] });
