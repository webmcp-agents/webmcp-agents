import { AgentChat } from "@webmcp-agents/client/chat";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { createLocalLLM } from "@webmcp-agents/client/local";

// A few short lines: small models cannot infer a site's flow from
// its tool names, so the agent says it. The model reads them.
const helper = defineWebAgent({
  id: "helper",
  instructions: [
    "To find a product: search_products with one key word.",
    "To show one: open_product with its slug.",
    "add_to_cart exists only on a product's page.",
  ],
});

// Once per page, outside any component: it holds the model.
const local = createLocalLLM({
  models: [
    "onnx-community/Qwen3-0.6B-ONNX",
    "onnx-community/Qwen3-1.7B-ONNX",
  ],
  maxSteps: 4,
});

// "smart" is a model of the agent server: the switcher offers it
// and the on-device model.
export function Chat() {
  return <AgentChat agent={helper} model="smart" llm={local} />;
}
