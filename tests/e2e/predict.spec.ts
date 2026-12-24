import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll, signUp } from "./helpers.ts";

test("a fan logs in from Predict, picks an over, and is scored live", async ({ page }) => {
  test.setTimeout(75_000); // The picked over has to be bowled.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Fan ${randomUUID().slice(0, 8)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: "Predict" }).click();
  await expect(page.getByRole("heading", { name: /^Predict over/ })).toBeVisible();
  await checkAccessibility(page);

  await page.getByRole("link", { name: "Log in to predict" }).click();
  await signUp(page, name);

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
  await expectNoSidewaysScroll(page);

  await page.reload(); // The pick is stored, not just shown.
  await expect(mine).toContainText("6–10");
  await expect(mine).toContainText(/\+(10|3) pts|Not bowled/, { timeout: 50_000 });
  if ((await mine.innerText()).includes("Not bowled")) return;
  // Everyone sees the leaderboard change without reloading.
  const row = page.getByRole("region", { name: "Match leaderboard" }).getByText(name);
  await expect(row).toBeVisible();
});
