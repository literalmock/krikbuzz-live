import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll, signUp } from "./helpers.ts";

test("a fan's message reaches another fan at once, and abuse is stopped", async ({
  page,
  browser,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Fan ${randomUUID().slice(0, 8)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByRole("link", { name: "Log in to chat" }).click();
  await signUp(page, name);

  const other = await browser.newPage();
  await other.goto("/#chat");
  await expect(other.getByRole("link", { name: "Log in to chat" })).toBeVisible();

  const box = page.getByLabel("Your message");
  await box.fill("What a catch!");
  await box.press("Enter");
  for (const view of [page, other]) {
    const mine = view.getByRole("article").filter({ hasText: name });
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("What a catch!");
    await expect(mine).toBeInViewport();
  }
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();

  await box.fill("you stupid idiot");
  await box.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Keep it friendly");
  await expect(box).toHaveValue("you stupid idiot"); // Kept, so it can be changed.
  await expect(other.getByText("you stupid idiot")).toHaveCount(0);
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);
  await other.close();
});
