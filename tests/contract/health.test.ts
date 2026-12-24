import { expect, test } from "vitest";

const baseUrl = process.env.TARGET_URL ?? "http://127.0.0.1:4000";

test("GET /api/health", async () => {
  const response = await fetch(new URL("/api/health", baseUrl));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});
