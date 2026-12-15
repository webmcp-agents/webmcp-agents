// The TanStack Router plugin generates this file in a real project.
// This cut-down copy lets the routes here type-check; the docs never
// show it.
import type {} from "@tanstack/react-start";

import type { Route as rootRoute } from "./routes/__root";
import type { Route as ApiAgentsRoute } from "./routes/api/agents/$";
import type { Route as IndexRoute } from "./routes/index";

declare module "@tanstack/react-router" {
  interface FileRoutesByPath {
    "/": {
      id: "/";
      path: "/";
      fullPath: "/";
      preLoaderRoute: typeof IndexRoute;
      parentRoute: typeof rootRoute;
    };
    "/api/agents/$": {
      id: "/api/agents/$";
      path: "/api/agents/$";
      fullPath: "/api/agents/$";
      preLoaderRoute: typeof ApiAgentsRoute;
      parentRoute: typeof rootRoute;
    };
  }
}
