import { expect } from "@webmcp-agents/core/testing";
import { test } from "@webmcp-agents/client/testing";
import {
  mockAdapter,
  text,
  toolCall,
} from "@webmcp-agents/client/testing";
import { WebAgentsProvider } from "@webmcp-agents/client/react";

import { Store, storeAgent } from "./app/store";

test("one run is one trace", async ({ tools, spans, mount }) => {
  mount(
    <WebAgentsProvider>
      <Store />
    </WebAgentsProvider>,
  );
  await expect.poll(() => tools.list()).toContain("add_to_cart");

  const adapter = mockAdapter([
    toolCall("add_to_cart", { id: "mug-01", qty: 2 }),
    text("Added."),
  ]);
  await storeAgent.invoke("Two mugs.", { llm: adapter });
  await spans.flush();

  expect(spans).toHaveSpan("invoke_agent store");
  expect(spans).toHaveSpan("execute_tool add_to_cart", {
    "webmcp.tool.state": "done",
  });
  expect(spans).toBeOneTrace();
});
