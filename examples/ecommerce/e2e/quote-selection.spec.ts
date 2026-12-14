/**
 * Quote a product description into the chat (R-SEL-2, R-SEL-5, task 4.13). `/api/agents/chat` is answered here, not by a
 * model: the test reads the request the chat sent and checks the quote travelled as its own part, before the text,
 * with the product page as its source. The selection is the person's own: a triple click on the description.
 */
import { expect, type Page, test } from "@playwright/test";
import { openApp } from "@webmcp-agents/core/testing/playwright";
// `window.agent`'s type: the devtools the provider installs in development declare it
import type {} from "@webmcp-agents/client/react";

const DESCRIPTION = "Waxed canvas with an inside pocket, big enough for a laptop and lunch.";

/** One AI SDK UI message stream (server-sent events) of `chunks`. */
const stream = (chunks: object[]): string => [...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join("");

/** Answer `/api/agents/chat`: ready on GET, one line of text on POST. Returns the POST bodies it saw. */
async function scriptedChat(page: Page): Promise<unknown[]> {
  const posts: unknown[] = [];
  await page.route("**/api/agents/chat", async (route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      await route.fulfill({ json: { enabled: true, model: "anthropic/claude-opus-5-5", provider: "anthropic" } });
      return;
    }
    posts.push(req.postDataJSON());
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
      body: stream([
        { type: "start", messageId: "m1" },
        { type: "start-step" },
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: "Yes, a 15-inch laptop fits." },
        { type: "text-end", id: "t1" },
        { type: "finish-step" },
        { type: "finish" },
      ]),
    });
  });
  return posts;
}

/** The agent server's manifest with voice mode on, as with an OpenAI key set: the composer offers it beside Send. */
async function voiceModeOn(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === "/api/agents",
    async (route) => {
      const response = await route.fetch();
      const manifest = await response.json();
      await route.fulfill({ response, json: { ...manifest, realtime: { enabled: true, provider: "openai" } } });
    },
  );
}

test("select a product description, quote it, and ask about it", async ({ page, isMobile }) => {
  // on a phone the open panel covers the page; the touch placement is covered by the chat's browser tests
  test.skip(isMobile, "the open chat covers the description on a phone");
  const posts = await scriptedChat(page);
  await voiceModeOn(page);
  await openApp(page, "/product/canvas-tote");

  const chat = page.locator('div.wa-chat[data-wa-part="root"]');
  if (!(await chat.getByRole("textbox").isVisible())) await chat.getByRole("button", { name: /^Open/ }).click();

  // the person's own selection of the description
  const description = page.getByText(DESCRIPTION);
  await description.click({ clickCount: 3 });
  const quote = page.getByRole("button", { name: "Quote in chat" });
  await expect(quote).toBeVisible();
  // offering the button moved neither the selection nor the focus
  expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe(DESCRIPTION);

  await quote.click();
  const chip = chat.locator('[data-wa-part="quoteChip"]');
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText(DESCRIPTION);
  await expect(chat.getByRole("textbox")).toBeFocused();
  await expect(quote).toBeHidden();

  // quotes alone do not send: with no words typed, the composer still offers voice mode where Send would be
  await expect(chat.getByRole("button", { name: "Send" })).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Start voice mode" })).toBeVisible();

  await chat.getByRole("textbox").fill("Does a 15-inch laptop fit?");
  await chat.getByRole("textbox").press("Enter");

  // the message shows the quote above the person's words, and the chips leave the composer
  const sent = chat.locator('[data-wa-part="message"]').filter({ hasText: "Does a 15-inch laptop fit?" });
  await expect(sent.locator('[data-wa-part="quoteChip"]')).toContainText(DESCRIPTION);
  await expect(chat.locator('[data-wa-part="composer"] [data-wa-part="quoteChip"]')).toHaveCount(0);
  await expect(chat.getByRole("log").getByText("Yes, a 15-inch laptop fits.")).toBeVisible();

  // what the server got: the quote as its own part, before the text, from this page
  await expect.poll(() => posts.length).toBe(1);
  const body = posts[0] as { messages: { role: string; parts: { type: string; text?: string; source?: { path: string } }[] }[] };
  const user = body.messages.at(-1)!;
  expect(user.role).toBe("user");
  expect(user.parts.map((p) => p.type)).toEqual(["quote", "text"]);
  expect(user.parts[0]).toMatchObject({ type: "quote", text: DESCRIPTION, source: { path: "/product/canvas-tote" } });
  expect(user.parts[1]).toMatchObject({ type: "text", text: "Does a 15-inch laptop fit?" });
});

test("the chat's own text is never offered", async ({ page }) => {
  await scriptedChat(page);
  await openApp(page, "/product/canvas-tote");
  const chat = page.locator('div.wa-chat[data-wa-part="root"]');
  if (!(await chat.getByRole("textbox").isVisible())) await chat.getByRole("button", { name: /^Open/ }).click();

  // the chat's empty-state text
  await chat.locator('[data-wa-part="emptyHint"]').click({ clickCount: 3 });
  await page.waitForTimeout(400);
  await expect(page.getByRole("button", { name: "Quote in chat" })).toHaveCount(0);
});
