import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const total = (page: Page) => page.locator(".board-total");
const newestBall = (page: Page) => page.locator(".feed-ball").first();

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}
async function expectNoSidewaysScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBe(0);
}

test.beforeEach(async ({ page }) => {
  // Movement would make contrast checks depend on timing.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("the score is live and new balls appear by themselves", async ({ page }) => {
  await page.goto("/");
  await expect(total(page)).toHaveText(/^\d+\/\d+$/);
  await expect(page.locator(".connection")).toHaveText("Live");
  const before = await newestBall(page).innerText();
  await expect(newestBall(page)).not.toHaveText(before, { timeout: 8000, useInnerText: true });
  await expectNoSidewaysScroll(page);
  await checkAccessibility(page);
});

test("the score stays in view while reading the feed, and earlier overs load", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(newestBall(page)).toBeVisible();
  const more = page.getByRole("button", { name: "Show earlier overs" });
  const count = await page.locator(".feed-ball").count();
  if (await more.isVisible()) {
    await more.click();
    await expect.poll(() => page.locator(".feed-ball").count()).toBeGreaterThan(count + 5);
  }
  await page.locator(".feed-ball").last().scrollIntoViewIfNeeded();
  await expect(page.locator(".pinned").first()).toBeInViewport();
  await expect(page.locator(".pinned").first()).toHaveText(/^[A-Z]{3} \d+\/\d+/);
  if (!isMobile) return;
  // Switching section starts at its top, just below the tabs.
  await page.getByRole("tab", { name: "Scorecard" }).click();
  await expect(page.locator("section[aria-labelledby^=innings-] h2").first()).toBeInViewport();
});

test("the scorecard adds up to the score", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    // Tabs work from the keyboard.
    await page.getByRole("tab", { name: "Feed" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Scorecard" })).toBeFocused();
  }
  const card = page.locator("section[aria-labelledby^=innings-]").first();
  await expect(card).toBeVisible();
  // Read in one go, because a ball could land between two reads.
  const sums = await card.evaluate((element) => {
    const number = (text?: string | null) => Number(text?.match(/\d+/)?.[0]);
    const rows = [...(element.querySelector("table")?.querySelectorAll("tbody tr") ?? [])];
    return {
      bat: rows.reduce((sum, row) => sum + number(row.querySelector("td")?.textContent), 0),
      extras: number(element.querySelector(".card-lines strong")?.textContent),
      total: number(element.querySelector("h2 .mono")?.textContent),
    };
  });
  expect(sums.bat + sums.extras).toBe(sums.total);
  await expectNoSidewaysScroll(page);
  await checkAccessibility(page);
});

test("a lost connection is shown, then the match catches up by itself", async ({ page }) => {
  let blocked = false;
  let cut = () => {};
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    if (blocked) {
      ws.close();
      return;
    }
    ws.connectToServer();
    cut = () => ws.close();
  });
  await page.goto("/");
  await expect(page.locator(".connection")).toHaveText("Live");
  blocked = true;
  cut();
  await expect(page.locator(".connection")).toHaveText("Reconnecting");
  await page.waitForTimeout(5500); // Long enough to miss at least two balls.
  blocked = false;
  await expect(page.locator(".connection")).toHaveText("Live", { timeout: 15_000 });
  // The page works the score out ball by ball, so it only agrees if none was missed.
  await expect
    .poll(async () => {
      const response = await page.request.get("/api/matches/demo");
      const { score } = (await response.json()).match;
      return (await total(page).innerText()) === `${score.runs}/${score.wickets}`;
    })
    .toBe(true);
});

test("a match that has not started says so, and does not blame the connection", async ({
  page,
}) => {
  await page.route("**/api/matches/demo", (route) =>
    route.fulfill({ json: { match: { state: null, seq: 0, run: null } } }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "has not started yet" })).toBeVisible();
  await checkAccessibility(page);
});

test("when the match cannot load, it says so and recovers", async ({ page }) => {
  await page.route("**/api/matches/demo", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Can't reach the match");
  await checkAccessibility(page);
  await page.unroute("**/api/matches/demo");
  await page.getByRole("button", { name: "Try now" }).click();
  await expect(total(page)).toBeVisible();
});

test("a fan signs up, stays logged in after a reload, and logs out", async ({ page }) => {
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto("/");
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeFocused();
  await expect(total(page)).toBeVisible();
  await page.getByRole("button", { name: "Back to the match" }).click();
  await expect(newestBall(page)).toBeVisible();
  await page.goBack();

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password.");
  await checkAccessibility(page);

  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill("Asha");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("a good password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.getByRole("button", { name: "Create account" }).click();
  const account = page.getByRole("link", { name: "Asha" });
  await expect(account).toBeVisible();
  await expect(newestBall(page)).toBeVisible();

  await page.reload();
  await account.click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
});

test("the theme button switches the theme, and the choice survives a reload", async ({ page }) => {
  await page.goto("/");
  const ground = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const before = await ground();
  await page.getByRole("button", { name: /^Switch to (dark|light) theme$/ }).click();
  const after = await ground();
  expect(after).not.toBe(before);
  await expect(total(page)).toBeVisible();
  await checkAccessibility(page);
  await page.reload();
  expect(await ground()).toBe(after);
  await page.getByRole("button", { name: /^Switch to/ }).click();
  expect(await ground()).toBe(before);
});
