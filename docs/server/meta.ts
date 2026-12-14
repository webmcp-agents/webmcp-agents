import { defineMeta } from "blume";

// The agent server: one file for every route the page's agents need. The overview first, then mounting it, who may
// use it, and tools that run on it.
export default defineMeta({
  title: "Server",
  icon: "server",
  order: 4,
  pages: ["index", "frameworks", "existing-backend", "access", "server-tools"],
});
