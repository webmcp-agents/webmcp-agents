import { defineRoute } from "relkit/routes";

import { server } from "../../../../agents/server";

// One raw route for every feature: GET is the manifest, POST the
// features. RelKit reserves ALL, so each method is its own export.
export const GET = defineRoute({
  id: "agents.manifest",
  handler: (request) => server.fetch(request),
});

export const POST = defineRoute({
  id: "agents.features",
  handler: (request) => server.fetch(request),
});
