import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll } from "./helpers.ts";

const summary = {
  run: 1,
  innings: 1,
  battingTeam: "Mumbai Monsoons",
  score: "182/4",
  summary: "Mumbai Monsoons reached 182/4 in their 20 overs.",
  highlights: [
    "Rohan Teligar scored 66 runs not out.",
    "Madhav Kurien took 4 wickets for 21 runs.",
    "Surya Pandiyar conceded 18 runs in over 18.",
  ],
  source: "ai",
};

test("a finished innings is summed up at the top of the feed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/summaries", (route) => route.fulfill({ json: { summaries: [summary] } }));
  await page.goto("/");
  const card = page.locator("details.summary");
  const heading = card.locator("summary");
  await expect(heading).toContainText("Mumbai Monsoons innings");
  await expect(heading).toContainText("182/4");
  await expect(heading).toContainText("AI summary");

  // It may start open or closed, depending on how far the innings after it has gone.
  if ((await card.getAttribute("open")) === null) {
    await heading.focus();
    await page.keyboard.press("Enter");
  }
  await expect(card.getByText(summary.summary)).toBeVisible();
  await expect(card.getByRole("listitem")).toHaveText(summary.highlights);
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);

  await heading.focus();
  await page.keyboard.press("Enter");
  await expect(card.getByText(summary.summary)).toBeHidden();
});

test("without a finished innings, or if summaries fail, the feed is as usual", async ({ page }) => {
  await page.route("**/summaries", (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto("/");
  await expect(page.locator(".feed-list, .feed-row, .over-end").first()).toBeVisible();
  await expect(page.locator("details.summary")).toHaveCount(0);
});
