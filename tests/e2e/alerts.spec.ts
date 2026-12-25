import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll } from "./helpers.ts";

test.beforeEach(async ({ page, request }) => {
  const { publicKey } = await (await request.get("/api/push/key")).json();
  test.skip(!publicKey, "This server has no VAPID keys");
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a fan turns wicket alerts on and off", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  // A real subscription needs Google's servers. This one only looks real to ours.
  await page.addInitScript(() => {
    const base64url = (bytes: ArrayBuffer) =>
      btoa(String.fromCharCode(...new Uint8Array(bytes)))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
    let current: object | null = null;
    PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
    PushManager.prototype.subscribe = async () => {
      const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
        "deriveBits",
      ]);
      const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${crypto.randomUUID()}`;
      const p256dh = base64url(await crypto.subtle.exportKey("raw", pair.publicKey));
      const auth = base64url(crypto.getRandomValues(new Uint8Array(16)).buffer);
      current = {
        endpoint,
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: async () => {
          current = null;
          return true;
        },
      };
      return current as PushSubscription;
    };
  });
  await page.goto("/");
  const alerts = page.getByRole("region", { name: "Wicket alerts" });
  const saved = page.waitForResponse(
    (response) => response.url().endsWith("/push") && response.request().method() === "POST",
  );
  await alerts.getByRole("button", { name: "Turn on" }).click();
  expect((await saved).status()).toBe(201);
  await expect(alerts).toContainText("On for this device");
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);
  const removed = page.waitForResponse(
    (response) => response.url().endsWith("/push") && response.request().method() === "DELETE",
  );
  await alerts.getByRole("button", { name: "Turn off" }).click();
  expect((await removed).status()).toBe(200);
  await expect(alerts.getByRole("button", { name: "Turn on" })).toBeVisible();
});

test("a browser without a push service says so", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  // What Helium does.
  await page.addInitScript(() => {
    PushManager.prototype.subscribe = async () => {
      throw new DOMException("Registration failed - push service error", "AbortError");
    };
  });
  await page.goto("/");
  const alerts = page.getByRole("region", { name: "Wicket alerts" });
  await alerts.getByRole("button", { name: "Turn on" }).click();
  await expect(alerts.getByRole("alert")).toContainText("could not reach a push service");
  await expect(alerts.getByRole("button", { name: "Turn on" })).toBeEnabled();
  await expectNoSidewaysScroll(page);
});

test("an alert that arrives is shown, and a newer one takes its place", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["notifications"]);
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const client = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    client.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    });
  });
  await client.send("ServiceWorker.enable");
  const registrationId = await registration;
  const shown = () =>
    page.evaluate(async () => {
      const { ready } = navigator.serviceWorker;
      return (await (await ready).getNotifications()).map(({ title, body }) => ({ title, body }));
    });
  for (const wickets of [1, 2]) {
    const alert = { title: `Wicket! Chennai Comets 24/${wickets}`, body: "Kulmi bowled." };
    await client.send("ServiceWorker.deliverPushMessage", {
      origin: new URL(baseURL ?? "").origin,
      registrationId,
      data: JSON.stringify(alert),
    });
    await expect.poll(shown).toEqual([alert]);
  }
});
