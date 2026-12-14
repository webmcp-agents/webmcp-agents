import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
} from "react-router";

import { server } from "../../../lib/agent-server";

// A resource route (no component): GET is the loader, every other
// method the action. Both get the web Request as it came.
export function loader({ request }: LoaderFunctionArgs) {
  return server.fetch(request);
}

export function action({ request }: ActionFunctionArgs) {
  return server.fetch(request);
}
