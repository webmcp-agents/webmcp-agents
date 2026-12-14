/**
 * The voice blocks in the shadcn chat, with Chromium's fake microphone (a tone, no prompt): voice mode opens the
 * microphone in the press and says why it stopped when the endpoint refuses the session; dictation starts and stops
 * from the composer; starting voice mode hides dictation (one microphone at a time). The voice endpoints are stubbed
 * with `page.route`, so no key and no provider are needed.
 */
import { expect, type Page, test } from "@playwright/test";

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

/**
 * The voice endpoints as a configured server answers them, minus the provider: a session is refused at minting.
 * `hold`: the session request never answers, so voice mode stays connecting until the person ends it.
 */
async function stubVoice(page: Page, { hold = false } = {}): Promise<{ realtimePosts: () => number }> {
  let posts = 0;
  await page.route("**/api/agents/realtime**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        json: {
          enabled: true,
          model: "gpt-realtime",
          provider: "openai",
          limits: { maxDurationMs: 600_000, idleMs: 60_000 },
          allowlist: null,
          agents: ["shopper"],
        },
      });
      return;
    }
    posts += 1;
    if (hold) return; // left pending: the session stays in `connecting`
    await route.fulfill({ status: 503, json: { error: "voice_not_configured" } });
  });
  await page.route("**/api/agents/transcribe**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        json: { enabled: true, model: "gpt-4o-mini-transcribe", provider: "openai", maxDurationMs: 60_000, maxBytes: 2_000_000 },
      });
      return;
    }
    await route.fulfill({ json: { text: "hello", durationMs: 800 } });
  });
  return { realtimePosts: () => posts };
}

async function openChat(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Assistant" }).click();
  await expect(page.getByRole("region", { name: "Assistant" })).toBeVisible();
}

test("voice mode starts in the press and says why the session stopped", async ({ page }) => {
  const stub = await stubVoice(page);
  await openChat(page);
  const voice = page.getByRole("button", { name: "Start voice mode" });
  await expect(voice).toBeVisible();
  await voice.click();
  // the session asked for a credential, was refused, and ended: the chat says why, with the button to start again
  await expect.poll(stub.realtimePosts).toBeGreaterThan(0);
  await expect(page.getByRole("alert").filter({ hasText: /^Voice mode stopped/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start voice mode" })).toHaveAttribute("aria-pressed", "false");
});

test("dictation starts and stops from the composer, and voice mode hides it", async ({ page }) => {
  await stubVoice(page, { hold: true });
  await openChat(page);
  const dictate = page.getByRole("button", { name: "Dictate" });
  await dictate.click();
  const stop = page.getByRole("button", { name: "Stop dictating" });
  await expect(stop).toHaveAttribute("aria-pressed", "true");
  await stop.click();
  await expect(page.getByRole("button", { name: "Dictate" })).toHaveAttribute("aria-pressed", "false");

  // one microphone at a time: while voice mode runs there is no dictation button
  await page.getByRole("button", { name: "Start voice mode" }).click();
  const end = page.getByRole("button", { name: "End voice mode" });
  await expect(end).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /^(Dictate|Stop dictating)$/ })).toHaveCount(0);
  // ending it brings dictation back
  await end.click();
  await expect(page.getByRole("button", { name: "Dictate" })).toBeVisible();
});
