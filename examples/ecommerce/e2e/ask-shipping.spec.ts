/**
 * The agent asks a shipping choice in the chat and reads the answer (R-UI-3, R-UI-11): Field Store passes `askChoice`
 * in its `ui`. `/api/agents/chat` is answered here, not by a model: the first request gets an `ask_choice` call, the next
 * (with the person's answer as the call's result) one line of text. A second test sends a message instead of
 * answering: the question is dismissed and the agent reads that the person did not answer.
 */
import { expect, type Page, test } from "@playwright/test";
import { manifestWith } from "./manifest";
import { openApp } from "@webmcp-agents/core/testing/playwright";

const SHIPPING = {
  question: "Which shipping do you want?",
  options: [
    { id: "standard", label: "Standard (3–5 days)" },
    { id: "express", label: "Express (1 day)" },
  ],
};

/** One AI SDK UI message stream (server-sent events) of `chunks`. */
const stream = (chunks: object[]): string => [...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join("");

const say = (id: string, text: string): string =>
  stream([
    { type: "start", messageId: id },
    { type: "start-step" },
    { type: "text-start", id: `${id}-t` },
    { type: "text-delta", id: `${id}-t`, delta: text },
    { type: "text-end", id: `${id}-t` },
    { type: "finish-step" },
    { type: "finish" },
  ]);

/** Answer `/api/agents/chat`: ready on GET; an `ask_choice` call, then text. Returns the POST bodies it saw. */
async function scriptedChat(page: Page): Promise<string[]> {
  const posts: string[] = [];
  await manifestWith(page);
  await page.route("**/api/agents/chat", async (route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      await route.fulfill({ json: { enabled: true, model: "anthropic/claude-opus-5-5", provider: "anthropic" } });
      return;
    }
    posts.push(req.postData() ?? "");
    const body =
      posts.length === 1
        ? stream([
            { type: "start", messageId: "m1" },
            { type: "start-step" },
            { type: "tool-input-available", toolCallId: "s1", toolName: "ask_choice", input: SHIPPING },
            { type: "finish-step" },
            { type: "finish" },
          ])
        : say(`m${posts.length}`, "Express it is.");
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
      body,
    });
  });
  return posts;
}

/** The chat open and asked about shipping: the question waits in the thread. */
async function asked(page: Page) {
  const posts = await scriptedChat(page);
  await openApp(page, "/");
  const chat = page.locator('div.wa-chat[data-wa-part="root"]');
  if (!(await chat.getByRole("textbox").isVisible())) await page.getByRole("button", { name: "Ask", exact: true }).click();
  await chat.getByRole("textbox").fill("Ship my order");
  await chat.getByRole("textbox").press("Enter");
  const question = chat.locator('[data-wa-part="uiComponent"][data-component="ask_choice"]');
  await expect(question).toHaveAttribute("data-state", "waiting");
  return { chat, question, posts };
}

test("the person picks Express in the chat; the agent reads it and goes on", async ({ page }) => {
  const { chat, question, posts } = await asked(page);
  const group = question.getByRole("radiogroup", { name: SHIPPING.question });
  // the radio input is visually hidden inside its label (React Aria): press the label, as a person does
  await group.getByText("Express (1 day)").click();
  await expect(group.getByRole("radio", { name: "Express (1 day)" })).toBeChecked();
  await question.getByRole("button", { name: "Submit" }).click();

  await expect.poll(() => posts.length).toBe(2);
  // the result's structuredContent, however deep in the request's JSON it sits
  expect(posts[1]).toMatch(/\\*"outcome\\*":\\*"accept\\*"/);
  expect(posts[1]).toMatch(/\\*"value\\*":\\*"express\\*"/);
  await expect(chat.getByRole("log").getByText("Express it is.")).toBeVisible();
  // the question stays as a read-only record of the answer
  await expect(question).toHaveAttribute("data-state", "answered");
  await expect(question.getByRole("radio", { name: "Express (1 day)" })).toBeChecked();
  await expect(question.getByRole("radio", { name: "Express (1 day)" })).toBeDisabled();
  await expect(question.getByRole("status")).toHaveText("Your answer: Express (1 day)");
});

test("a message sent instead of an answer dismisses the question", async ({ page }) => {
  const { chat, question, posts } = await asked(page);
  // the composer stays usable while the question waits
  await chat.getByRole("textbox").fill("Never mind, just standard");
  await chat.getByRole("textbox").press("Enter");

  await expect(question).toHaveAttribute("data-state", "dismissed");
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toMatch(/\\*"outcome\\*":\\*"cancel\\*"/);
  expect(posts[1]).toContain("Never mind, just standard");
});
