import { expect, test } from "@webmcp-agents/core/testing";
import {
  mockAdapter,
  renderChat,
  text,
  toolCall,
} from "@webmcp-agents/client/testing";
import { WebAgentsProvider } from "@webmcp-agents/client/react";
import { userEvent } from "vitest/browser";

import { Checkout } from "./app/checkout";
import { orders } from "./app/orders";

test("the person confirms the order in the chat", async ({
  tools,
  user,
  mount,
}) => {
  orders.clear();
  mount(
    <WebAgentsProvider>
      <Checkout />
    </WebAgentsProvider>,
  );
  await expect.poll(() => tools.list()).toContain("place_order");
  const chat = await renderChat({
    adapter: mockAdapter([
      toolCall("place_order"),
      text("Your order is placed."),
    ]),
  });
  await userEvent.type(chat.part("input")!, "Order it{Enter}");

  // A trusted click on the card's Confirm.
  await user.confirmInChat("place_order");
  await expect.poll(() => orders.get()).toHaveLength(1);
});

test("the person declines in the chat", async ({
  tools,
  user,
  mount,
}) => {
  orders.clear();
  mount(
    <WebAgentsProvider>
      <Checkout />
    </WebAgentsProvider>,
  );
  await expect.poll(() => tools.list()).toContain("place_order");
  const chat = await renderChat({
    adapter: mockAdapter([
      toolCall("place_order"),
      text("Okay, I won't."),
    ]),
  });
  await userEvent.type(chat.part("input")!, "Order it{Enter}");

  await user.declineInChat("place_order");
  await expect
    .poll(() => chat.part("toolCard")?.dataset.state)
    .toBe("cancelled");
  expect(orders.get()).toHaveLength(0);
});
