/**
 * `@webmcp-agents/core/agent`: `defineWebAgent`, one agent definition shared by the browser and the server, and the
 * model id types an agent's `model` and the server's `models` are checked against.
 *
 *   import { defineWebAgent } from "@webmcp-agents/core/agent";
 *   export const shopper = defineWebAgent({ id: "shopper", instructions: "Help people shop.", tools: [addToCart] });
 *
 * No DOM, React, `ai` or zod: the browser bundle, `vite.config.ts` and the server file all import it. The delegation,
 * tool-selection and quote helpers the client and server share are internal (`@webmcp-agents/core/internal`).
 */
export { defineWebAgent } from "./web-agent";
export type { WebAgent, WebAgentConfig, WebAgentInvokeOptions, WebAgentResult, WebAgentStep } from "./web-agent";
export type { KnownModelId, ModelId } from "./model-ids";
