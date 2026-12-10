import { describe, expect, it } from "vitest";
import { buildSystemPrompt, DEFAULT_SYSTEM_PROMPT } from "../src/server/system-prompt";

describe("DEFAULT_SYSTEM_PROMPT", () => {
  // Changed on purpose with the chat's Confirm and Decline (R-HITL-1, R-HITL-3): update this line only with the prompt.
  it("says the person confirms on the page or in the chat, and that a declined call is not retried", () => {
    const line = DEFAULT_SYSTEM_PROMPT.split("\n").find((l) => l.startsWith("- Some tools pause for the user to confirm"));
    expect(line).toMatchInlineSnapshot(
      `"- Some tools pause for the user to confirm (orders, payments, bookings, deletions). The user confirms or declines on the page or in this chat; you can't confirm for them. If a result says it is still waiting or needs the user, tell them to confirm on the page or in the chat; never claim it succeeded. If they declined, don't call it again unless they ask."`,
    );
    expect(DEFAULT_SYSTEM_PROMPT).not.toMatch(/confirm on the page \(/);
  });

  it("is the start of every built prompt", () => {
    expect(buildSystemPrompt(DEFAULT_SYSTEM_PROMPT, "/cart").startsWith(DEFAULT_SYSTEM_PROMPT)).toBe(true);
  });
});
