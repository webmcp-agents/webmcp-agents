/**
 * Voice mode in the playground (9.8): the chat's voice button over the cascade (on-device Whisper base and Supertonic
 * 3). Chromium's fake microphone stands in for the person; no model is downloaded here, so these check what happens
 * before the person agrees: nothing is fetched and the microphone is not asked for until they do (R-VOICE-1, R-VOICE-12).
 */
import { expect, type Page, test } from "@playwright/test";
import { openApp } from "@webmcp-agents/core/testing/playwright";

/** Count `getUserMedia` calls and model downloads (Hugging Face) from the first script on; the chat is configured. */
async function watch(page: Page): Promise<{ microphone: () => Promise<number>; models: string[] }> {
  await page.addInitScript(() => {
    const w = window as unknown as { __microphone: number };
    w.__microphone = 0;
    const original = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (original)
      navigator.mediaDevices.getUserMedia = (constraints) => {
        w.__microphone++;
        return original(constraints);
      };
  });
  // the chat can answer (voice mode is offered only then): the agent server's manifest says so, as with a key set
  await page.route(
    (url) => url.pathname === "/api/agents",
    async (route) => {
      const response = await route.fetch();
      const manifest = await response.json();
      await route.fulfill({ response, json: { ...manifest, chat: { ...manifest.chat, enabled: true } } });
    },
  );
  await page.route("**/api/agents/chat", (route) => route.abort());
  const models: string[] = [];
  page.on("request", (req) => {
    if (/huggingface\.co|hf\.co/.test(req.url())) models.push(req.url());
  });
  return { microphone: () => page.evaluate(() => (window as unknown as { __microphone: number }).__microphone), models };
}

const voiceButton = (page: Page) => page.locator('[data-wa-part="voiceButton"]');

/** Open the chat from its launcher, unless it is already open. */
async function openChat(page: Page): Promise<void> {
  if (await voiceButton(page).isVisible()) return;
  await page.locator('[data-wa-part="launcher"]').click();
}

test("the voice button asks once for both downloads, and nothing is fetched or recorded before the person agrees", async ({ page }) => {
  const seen = await watch(page);
  await openApp(page, "/");
  await openChat(page);
  await expect(voiceButton(page)).toBeVisible();
  await expect(voiceButton(page)).toHaveAttribute("data-state", "idle");
  await voiceButton(page).click();
  // one card, listing the speech model and the voice
  const card = page.locator('[data-wa-part="downloadCard"]');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(/Whisper/i);
  await expect(card).toContainText(/Supertonic/i);
  await expect(card).toContainText(/MB/);
  expect(await seen.microphone()).toBe(0);
  expect(seen.models).toEqual([]);
  await expect(voiceButton(page)).toHaveAttribute("data-state", "idle");
});

test("Escape on the page leaves voice mode off and the microphone closed", async ({ page }) => {
  const seen = await watch(page);
  await openApp(page, "/");
  await openChat(page);
  await voiceButton(page).click();
  await page.keyboard.press("Escape");
  await expect(voiceButton(page)).toHaveAttribute("data-state", "idle");
  expect(await seen.microphone()).toBe(0);
});
