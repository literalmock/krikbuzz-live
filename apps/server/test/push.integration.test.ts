import { createECDH, randomBytes } from "node:crypto";
import type { Ball } from "@krikbuzz/shared";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { buildApp } from "../src/app.ts";
import { alertWicket, type SendPush } from "../src/push/wicket-alerts.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
beforeAll(async () => {
  testDb = await createTestDb();
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db, pushKey: "the-public-key" });
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ('demo', 'A', 'B', 'live')",
  );
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});
beforeEach(() => testDb.db.query("DELETE FROM push_subscriptions"));

const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: {
    p256dh: createECDH("prime256v1").generateKeys("base64url"),
    auth: randomBytes(16).toString("base64url"),
  },
});
const call = (method: "POST" | "DELETE", payload: object, match = "demo", to = app) =>
  to.inject({ method, url: `/api/matches/${match}/push`, payload });
const stored = async () =>
  (await testDb.db.query("SELECT endpoint FROM push_subscriptions ORDER BY id")).rows.map((row) =>
    row.endpoint.split("/").at(-1),
  );

const wicket: Ball = {
  type: "ball",
  seq: 9,
  matchId: "demo",
  run: 1,
  innings: 1,
  over: 2,
  ballInOver: 3,
  legal: true,
  battingTeam: "Chennai Comets",
  striker: "Aarav Kulmi",
  nonStriker: "Ishan Varekar",
  bowler: "Dinesh Oviyan",
  runs: { batter: 0, extras: 0, total: 0 },
  extraType: null,
  wicket: { kind: "caught", playerOut: "Aarav Kulmi", fielder: "Devrat Solane" },
  score: { runs: 24, wickets: 2, overs: "1.3", runRate: 16, target: null },
  ts: "",
};

test("a device subscribes once however often it asks, and can leave", async () => {
  expect((await app.inject("/api/push/key")).json()).toEqual({ publicKey: "the-public-key" });
  const phone = device("phone");
  expect((await call("POST", phone)).statusCode).toBe(201);
  // Browsers add fields, such as an expiry time.
  expect((await call("POST", { ...phone, expirationTime: null })).statusCode).toBe(201);
  expect(await stored()).toEqual(["phone"]);
  expect((await call("DELETE", { endpoint: phone.endpoint })).statusCode).toBe(200);
  expect(await stored()).toEqual([]);
});

test.each([
  "http://fcm.googleapis.com/x",
  "https://fcm.googleapis.com:8443/x",
  "https://fcm.googleapis.com.evil.example/x",
  "https://evil.example/fcm.googleapis.com",
  "https://user@fcm.googleapis.com/x",
  "https://evilpush.apple.com.example/x",
  "https://127.0.0.1/x",
  "https://localhost/x",
  "not an address",
])("the server never agrees to send to %s", async (endpoint) => {
  const response = await call("POST", { ...device("x"), endpoint });
  expect(response.statusCode).toBe(400);
  expect(response.json().error.code).toBe("INVALID_INPUT");
});

test.each([
  "https://web.push.apple.com/x",
  "https://updates.push.services.mozilla.com/wpush/v2/x",
  "https://wns2-par02p.notify.windows.com/w/?token=x",
])("the push service %s is accepted", async (endpoint) => {
  expect((await call("POST", { ...device("x"), endpoint })).statusCode).toBe(201);
});

test("bad keys, unknown matches and a server without keys are refused", async () => {
  const phone = device("phone");
  const badKey = { ...phone, keys: { ...phone.keys, p256dh: "A".repeat(87) } };
  expect((await call("POST", badKey)).statusCode).toBe(400);
  expect((await call("POST", phone, "nope")).statusCode).toBe(404);
  const without = buildApp({ authSecret: TEST_SECRET, db: testDb.db });
  expect((await without.inject("/api/push/key")).json()).toEqual({ publicKey: null });
  expect((await call("POST", phone, "demo", without)).statusCode).toBe(503);
  await without.close();
});

test("a wicket reaches every device once, and devices that are gone are forgotten", async () => {
  // More than are sent at once.
  const names = Array.from({ length: 58 }, (_, i) => `d${i}`);
  for (const name of names) {
    const { endpoint, keys } = device(name);
    await testDb.db.query(
      "INSERT INTO push_subscriptions (match_id, endpoint, p256dh, auth) VALUES ('demo', $1, $2, $3)",
      [endpoint, keys.p256dh, keys.auth],
    );
  }
  const warn = vi.fn();
  const send = vi.fn<SendPush>(async ({ endpoint }) => {
    if (endpoint.endsWith("/d3")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    if (endpoint.endsWith("/d55")) throw Object.assign(new Error("busy"), { statusCode: 503 });
  });
  const options = { db: testDb.db, send, log: { warn } };

  await alertWicket(options, { ...wicket, wicket: null });
  expect(send).not.toHaveBeenCalled();

  await alertWicket(options, wicket);
  expect(send.mock.calls.map(([to]) => to.endpoint.split("/").at(-1)).sort()).toEqual(
    names.toSorted(),
  );
  expect(JSON.parse(send.mock.calls[0]?.[1] ?? "")).toEqual({
    title: "Wicket! Chennai Comets 24/2",
    body: "Aarav Kulmi caught by Devrat Solane. 1.3 overs.",
  });
  expect(await stored()).toEqual(names.filter((name) => name !== "d3"));
  expect(warn).toHaveBeenCalledExactlyOnceWith({ failed: 1, first: 503 }, expect.any(String));
});
