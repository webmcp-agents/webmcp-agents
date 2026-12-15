import type { Page } from "@playwright/test";

/**
 * Serve the agent server's real manifest with the chat on, plus `extra`: a spec that answers `/api/agents/chat` itself
 * needs no model key, but without one (CI) the real manifest says the chat is off and its composer never takes input.
 * Registered again by the same page, the later call wins (Playwright runs the newest matching route first).
 */
export async function manifestWith(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await page.route(
    (url) => url.pathname === "/api/agents",
    async (route) => {
      const response = await route.fetch();
      const manifest = await response.json();
      await route.fulfill({ response, json: { ...manifest, chat: { enabled: true }, ...extra } });
    },
  );
}
