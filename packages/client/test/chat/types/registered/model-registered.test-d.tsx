/**
 * Type test for `model` once the app registers its server's type (R-CMODEL-3, R-CMODEL-4, D19): only the server's
 * names type-check. Its own program (`tsconfig.json` here), so the augmentation reaches no other test.
 */
import { expectTypeOf } from "vitest";
import { AgentChat } from "../../../../src/chat/components/AgentChat";
import { useAgentChat } from "../../../../src/chat/session/use-agent-chat";
import type { ModelName } from "../../../../src/chat/session/use-chat-adapters";
import { useWebAgent } from "../../../../src/chat/session/use-web-agent";
import { defineWebAgent } from "@webmcp-agents/core/agent";

// the one line an app writes, type-only: no server code reaches the page
declare module "@webmcp-agents/core" {
  interface Register {
    server: typeof import("./server").default;
  }
}

expectTypeOf<ModelName>().toEqualTypeOf<"fast" | "smart">();

export const named = <AgentChat model="smart" />;
export const switcher = <AgentChat model={["fast", "smart"]} />;
// @ts-expect-error Type '"smrt"' is not assignable to type '"fast" | "smart"'.
export const misspelt = <AgentChat model="smrt" />;
// @ts-expect-error a list is checked name by name
export const misspeltInList = <AgentChat model={["fast", "smrt"]} />;

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop." });
export function Custom() {
  useAgentChat({ model: "fast" });
  // @ts-expect-error not a server model
  useAgentChat({ model: "fastest" });
  useWebAgent(shopper, { model: "smart" });
  // @ts-expect-error not a server model
  useWebAgent(shopper, { model: "smarter" });
  return null;
}
