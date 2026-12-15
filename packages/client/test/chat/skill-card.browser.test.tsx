/**
 * A skill call's card (R-CHAT-8, task 5.10): `load_skill` and `read_skill_file`, answered on the server, are named from
 * the catalog ("Read skill: <name>", "Read <path> from skill: <name>"), in English and in a locale, with no arguments
 * line repeating the name.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { ar } from "../../src/chat/locales/ar";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const names = () => [...host().querySelectorAll('[data-wa-part="toolName"]')].map((el) => el.textContent);

/** A run that loads a skill and reads one of its files, both answered by the server (the stubs it sends). */
const skillRun = () =>
  mockAdapter(async function* () {
    yield { type: "message-start", messageId: "a1" };
    yield { type: "tool-call", messageId: "a1", id: "s1", name: "load_skill", input: { name: "returns-policy" } };
    yield { type: "tool-result", id: "s1", output: { content: [{ type: "text", text: 'Loaded the skill "returns-policy".' }] } };
    yield {
      type: "tool-call",
      messageId: "a1",
      id: "s2",
      name: "read_skill_file",
      input: { name: "returns-policy", path: "references/carriers.md" },
    };
    yield {
      type: "tool-result",
      id: "s2",
      output: { content: [{ type: "text", text: 'Read "references/carriers.md" from the skill "returns-policy".' }] },
    };
    yield { type: "text-delta", messageId: "a1", delta: "Mugs can't be returned." };
    yield { type: "finish", reason: "stop" };
  });

describe("a skill call's tool card", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("reads “Read skill: <name>” and “Read <path> from skill: <name>”, without an arguments line", async () => {
    await render(<AgentChat llm={skillRun()} defaultOpen storageKey={false} />);
    await userEvent.type(host().querySelector("textarea")!, "Can I return a mug?{Enter}");
    await until(() => names().length === 2, 3000, "two skill cards");
    expect(names()).toEqual(["Read skill: returns-policy", "Read references/carriers.md from skill: returns-policy"]);
    expect(host().querySelector('[data-wa-part="toolInput"]')).toBeNull();
    expect(host().textContent).not.toContain("Load skill");
  });

  it("words it from the locale's catalog", async () => {
    await render(<AgentChat llm={skillRun()} messages={ar} locale="ar" defaultOpen storageKey={false} />);
    await userEvent.type(host().querySelector("textarea")!, "هل يمكنني إرجاع كوب؟{Enter}");
    await until(() => names().length === 2, 3000, "two skill cards");
    expect(names()).toEqual(["قراءة المهارة: returns-policy", "قراءة references/carriers.md من المهارة: returns-policy"]);
  });
});
