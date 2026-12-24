import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

test("a fan logs in from Predict, picks an over, and is scored live", async ({ page }) => {
  test.setTimeout(75_000); // The picked over has to be bowled.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Fan ${randomUUID().slice(0, 8)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: "Predict" }).click();
  await expect(page.getByRole("heading", { name: /^Predict over/ })).toBeVisible();
  await checkAccessibility(page);

  await page.getByRole("link", { name: "Log in to predict" }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("a good password");
  await page.getByRole("button", { name: "Create account" }).click();

  // Back where the fan was. An over may start at any moment, which clears the choice, so try again.
  const picked = page.getByText("You picked 6–10");
  await expect(async () => {
    await page.getByRole("radio", { name: "6–10 runs" }).check({ timeout: 1000 });
    await page.getByRole("button", { name: "Lock 6–10" }).click({ timeout: 1000 });
    await expect(picked).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(page.getByRole("radio", { name: "6–10 runs" })).toBeDisabled();
  const mine = page.getByRole("region", { name: "Your picks" }).getByRole("listitem").last();
  await expect(mine).toContainText("Not started");
  await checkAccessibility(page);
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBe(0);

  await page.reload(); // The pick is stored, not just shown.
  await expect(mine).toContainText("6–10");
  await expect(mine).toContainText(/\+(10|3) pts|Not bowled/, { timeout: 50_000 });
  if ((await mine.innerText()).includes("Not bowled")) return;
  // Everyone sees the leaderboard change without reloading.
  const row = page.getByRole("region", { name: "Match leaderboard" }).getByText(name);
  await expect(row).toBeVisible();
});
