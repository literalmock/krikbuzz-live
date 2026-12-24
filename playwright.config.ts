import { defineConfig, devices } from "@playwright/test";

/** Browser tests against a running server. Uses the Chrome already installed. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.TARGET_URL ?? "http://127.0.0.1:4000",
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
    {
      name: "small-phone-dark",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 640 }, colorScheme: "dark" },
    },
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
  ],
});
