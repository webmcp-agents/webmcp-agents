/**
 * Checkout confirmed, and declined, from the chat's card with a real click (R-HITL-1, R-HITL-3). `/api/agents/chat` is
 * answered here, not by a model: the first request gets a `checkout` call, the next (with the call's result) one line
 * of text. The order is placed by the tool's `execute` alone; the page's Place order button is never clicked.
 */
import { expect, type Page, test } from "@playwright/test";
import { manifestWith } from "./manifest";
import { listTools, openApp, parkedOn, runTool } from "@webmcp-agents/core/testing/playwright";
// `window.agent`'s type: the devtools the provider installs in development declare it
import type {} from "@webmcp-agents/client/react";

const CONTACT = {
  email: "mustafa@mail.test",
  name: "Mustafa Elsayed",
  address: "King Fahd Road 2411, Al Olaya",
  city: "Riyadh",
  postcode: "12214",
  country: "Saudi Arabia",
};

/** One AI SDK UI message stream (server-sent events) of `chunks`. */
const stream = (chunks: object[]): string => [...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join("");

/** Answer `/api/agents/chat`: ready on GET; a `checkout` call, then text. Returns the POST bodies it saw. */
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
    const first = posts.length === 1;
    const body = first
      ? stream([
          { type: "start", messageId: "m1" },
          { type: "start-step" },
          { type: "tool-input-available", toolCallId: "c1", toolName: "checkout", input: CONTACT },
          { type: "finish-step" },
          { type: "finish" },
        ])
      : stream([
          { type: "start", messageId: "m2" },
          { type: "start-step" },
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: "Done." },
          { type: "text-end", id: "t1" },
          { type: "finish-step" },
          { type: "finish" },
        ]);
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
      body,
    });
  });
  return posts;
}

/** A tote in the cart, on /checkout, the chat open and asked to place the order: the card waits on its confirmation. */
async function parkedInChat(page: Page) {
  const posts = await scriptedChat(page);
  await openApp(page, "/product/canvas-tote");
  await expect.poll(() => listTools(page)).toContain("add_to_cart");
  await runTool(page, "add_to_cart", { qty: 1 });
  await page.keyboard.press("Escape");
  await page.goto("/checkout");
  await page.waitForFunction(() => !!window.agent);
  await expect.poll(() => listTools(page)).toContain("checkout");

  const chat = page.locator('div.wa-chat[data-wa-part="root"]');
  if (!(await chat.getByRole("textbox").isVisible())) await page.getByRole("button", { name: "Ask", exact: true }).click();
  await chat.getByRole("textbox").fill("Place my order");
  await chat.getByRole("textbox").press("Enter");

  await parkedOn(page, page.getByRole("button", { name: /^Place order/ }));
  const card = chat.locator('[data-wa-part="toolCard"]');
  await expect(card).toHaveAttribute("data-state", "awaiting-confirmation");
  const confirm = card.getByRole("button", { name: /^Confirm Checkout: Click "Place order/ });
  const decline = card.getByRole("button", { name: /^Decline Checkout: Click "Place order/ });
  await expect(confirm).toBeVisible();
  await expect(decline).toBeVisible();
  return { chat, card, confirm, decline, posts };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("e2e")) return;
    sessionStorage.setItem("e2e", "1");
    sessionStorage.removeItem("field-store:cart");
  });
});

test("Confirm in the chat places the order with a real click", async ({ page }) => {
  let pageClicks = 0;
  await page.exposeFunction("__placeOrderClicked", () => pageClicks++);
  const { card, confirm, posts } = await parkedInChat(page);
  // the page button's own handler must not run: count its clicks from the page
  await page.getByRole("button", { name: /^Place order/ }).evaluate((el) => {
    el.addEventListener("click", () => (window as unknown as { __placeOrderClicked(): void }).__placeOrderClicked());
  });

  // a script's click on Confirm does nothing
  await confirm.evaluate((el) => (el as HTMLButtonElement).click());
  await page.waitForTimeout(300);
  await expect(card).toHaveAttribute("data-state", "awaiting-confirmation");

  await confirm.click();
  await expect(page).toHaveURL(/\/order\/FS-[A-Z0-9]{4}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Order FS-[A-Z0-9]{4} confirmed$/);
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toMatch(/Order FS-[A-Z0-9]{4} placed for \$46\.00\./);
  expect(pageClicks).toBe(0);
});

test("Decline in the chat answers cancelled and places nothing", async ({ page }) => {
  const { card, decline, posts } = await parkedInChat(page);
  await decline.click();
  await expect(card).toHaveAttribute("data-state", "cancelled");
  await expect(page.locator(".agent-cursor.is-waiting")).toHaveCount(0);
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toContain("the user declined. Do not call it again unless they ask.");
  await expect(page).toHaveURL(/\/checkout$/);
});
