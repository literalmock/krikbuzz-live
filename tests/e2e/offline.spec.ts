import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll } from "./helpers.ts";

test("the app opens without a network, with the last score, and then catches up", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".connection")).toHaveText("Live");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const total = page.locator(".board-total");

  await context.setOffline(true);
  await page.reload();
  const note = page.getByText(/^Not connected\. This is the score saved at .*\d/);
  await expect(note).toBeVisible();
  await expect(total).toHaveText(/^\d+\/\d+$/);
  await expect(page.locator(".feed-ball").first()).toBeVisible();
  await expect(page.locator(".connection")).toHaveText("Reconnecting");
  await page.getByRole("tab", { name: "Scorecard" }).click();
  const heading = page.locator("section[aria-labelledby^=innings-] h2 .mono").first();
  await expect(heading).toContainText(await total.innerText());
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole("tab", { name: "Predict" }).click();
  await expect(page.getByText("Predictions need a connection.")).toBeVisible();

  await context.setOffline(false);
  await expect(note).toBeHidden({ timeout: 15_000 });
  await expect(page.locator(".connection")).toHaveText("Live");
  await expect(page.getByText("Predictions need a connection.")).toBeHidden();
});

test("the app can be installed", async ({ page }) => {
  await page.goto("/");
  const client = await page.context().newCDPSession(page);
  const { errors } = await client.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  const { installabilityErrors } = await client.send("Page.getInstallabilityErrors");
  // Playwright's pages are private windows, where nothing can be installed.
  expect(installabilityErrors.map(({ errorId }) => errorId)).toEqual(["in-incognito"]);
});
