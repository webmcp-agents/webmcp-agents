import { server } from "../lib/agent-server";

// A Worker on the route example.com/api/agents*: its default export
// is an object with fetch, which the server is. With nodejs_compat,
// the Worker's secrets are in process.env.
export default server;
