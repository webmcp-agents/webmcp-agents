/**
 * apply_promo, the playground's declarative form, hides itself once its submit applies the code. Its tool stays
 * registered until the call has answered (D21), so the agent gets the answer with no `useToolAnswer` in the app
 * (R-CUSTOM-6), and the tool goes once it has.
 */
import { expect, test } from "@playwright/test";
import { listTools, openApp, runTool } from "@webmcp-agents/core/testing/playwright";

test("apply_promo answers the agent although its form hides on submit", async ({ page }) => {
  await openApp(page, "/");
  await expect.poll(() => listTools(page)).toContain("apply_promo");
  const form = page.locator('form[toolname="apply_promo"]');
  await expect(form).toBeVisible();

  expect(await runTool(page, "apply_promo", { code: "123" })).toBe("Promo 123 applied: 10% off your order.");
  await expect(form).toHaveCount(0);
  await expect.poll(() => listTools(page)).not.toContain("apply_promo");
});

test("a wrong code answers with an error and keeps the form", async ({ page }) => {
  await openApp(page, "/");
  await expect.poll(() => listTools(page)).toContain("apply_promo");
  expect(await runTool(page, "apply_promo", { code: "nope" })).toBe('Error [invalid_input]: Promo code "nope" is not valid.');
  await expect(page.locator('form[toolname="apply_promo"]')).toBeVisible();
  expect(await listTools(page)).toContain("apply_promo");
});
