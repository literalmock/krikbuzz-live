import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll, signUp } from "./helpers.ts";

test("a fan asks about the match, and gets an honest no to anything else", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("tab", { name: "Ask" }).click();
  await expect(page.getByRole("heading", { name: "Ask the match" })).toBeVisible();
  await checkAccessibility(page);
  await page.getByRole("link", { name: "Log in to ask" }).click();
  await signUp(page, `Fan ${randomUUID().slice(0, 8)}`);

  // An example question is asked with one tap.
  await page.getByRole("button", { name: "What happened in over 1?" }).click();
  const newest = page.getByRole("article").first();
  await expect(newest).toContainText(/bowled by \w+ \w+: \d+ runs? and \d+ wickets?/);

  const box = page.getByLabel("Your question");
  await box.fill("Who won the toss?");
  await box.press("Enter");
  await expect(newest).toContainText("Who won the toss?", { timeout: 10_000 });
  await expect(newest).toContainText('Try "Who is the top scorer?"');
  await expect(box).toHaveValue("");
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);

  // The answers are still there after a look at another tab.
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByRole("tab", { name: "Ask" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
});
