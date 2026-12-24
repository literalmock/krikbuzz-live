import { expect, test } from "vitest";

const BASE = process.env.TARGET_URL ?? "http://127.0.0.1:4000";

test("the key for wicket alerts is public, or null where alerts are off", async () => {
  const response = await fetch(`${BASE}/api/push/key`);
  expect(response.status).toBe(200);
  const { publicKey } = await response.json();
  if (publicKey !== null) expect(publicKey).toMatch(/^[\w-]{87}$/);
});

test("alerts cannot be sent to an address that is not a push service", async () => {
  const response = await fetch(`${BASE}/api/matches/demo/push`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: "https://example.com/x", keys: { p256dh: "x", auth: "x" } }),
  });
  // 503 where alerts are off.
  expect([400, 503]).toContain(response.status);
});
