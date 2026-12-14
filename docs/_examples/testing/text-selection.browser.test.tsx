import { expect, test } from "@webmcp-agents/core/testing";
import {
  mockAdapter,
  renderChat,
  text,
} from "@webmcp-agents/client/testing";
import { userEvent } from "vitest/browser";

test("the person quotes a description and asks about it", async ({
  user,
  mount,
}) => {
  mount(<p>Stoneware, 350 ml. Hand wash recommended.</p>);
  const chat = await renderChat({
    adapter: mockAdapter([text("Hand wash it to keep the glaze.")]),
    props: { textSelection: true },
  });

  // A trusted selection, then a trusted click on "Quote in chat".
  await user.select("Hand wash recommended.");
  await userEvent.click(chat.part("quoteButton")!);
  expect(chat.part("composer")!).toHaveQuote("Hand wash recommended.");

  await userEvent.type(
    chat.part("input")!,
    "Is it dishwasher safe?{Enter}",
  );
  // Sent: the quote shows above the person's words in the thread.
  await expect
    .poll(() => chat.part("messages")?.textContent)
    .toContain("Hand wash it to keep the glaze.");
  expect(chat.part("messages")!).toHaveQuote("Hand wash recommended.");
});
