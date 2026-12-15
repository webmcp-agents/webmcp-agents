import { expect, test } from "@webmcp-agents/core/testing";
import {
  mockAdapter,
  renderChat,
  text,
  toolCall,
} from "@webmcp-agents/client/testing";
import { askChoice } from "@webmcp-agents/client/ui";
import { userEvent } from "vitest/browser";

const shipping = {
  question: "Which shipping?",
  options: [
    { id: "standard", label: "Standard" },
    { id: "express", label: "Express" },
  ],
};

test("the person picks a shipping speed in the chat", async ({
  user,
}) => {
  const adapter = mockAdapter([
    toolCall("ask_choice", shipping),
    text("Express it is."),
  ]);
  const chat = await renderChat({
    adapter,
    props: { ui: [askChoice] },
  });
  await userEvent.type(chat.part("input")!, "Ship it{Enter}");

  // Trusted clicks on the option, then on Submit.
  await user.answer("ask_choice", "express");
  await expect
    .poll(() => chat.part("messages")?.textContent)
    .toContain("Express it is.");
});
