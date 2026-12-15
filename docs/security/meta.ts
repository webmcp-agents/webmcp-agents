import { defineMeta } from "blume";

// Locking the agent server to your page: read in order, or jump to the layer you need.
export default defineMeta({
  title: "Security",
  icon: "shield",
  order: 5,
  pages: ["index", "sessions", "tool-allowlist", "turnstile", "limits", "redaction", "remote-skills"],
});
