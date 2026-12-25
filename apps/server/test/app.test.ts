import { expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { TEST_SECRET } from "./test-db.ts";

const healthy = { query: async () => ({ rows: [] }) } as never;
const broken = {
  query: async () => {
    throw new Error("connection refused at secret-host");
  },
} as never;

test("health returns exactly the contract response, even without a database", async () => {
  const response = await buildApp({ authSecret: TEST_SECRET, db: broken }).inject("/api/health");
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
});

test("ready reports the database state without leaking details", async () => {
  expect(
    (await buildApp({ authSecret: TEST_SECRET, db: healthy }).inject("/api/ready")).statusCode,
  ).toBe(200);
  const response = await buildApp({ authSecret: TEST_SECRET, db: broken }).inject("/api/ready");
  expect(response.statusCode).toBe(503);
  expect(response.body).not.toContain("secret-host");
});

test("unknown API routes use the shared error shape", async () => {
  const response = await buildApp({ authSecret: TEST_SECRET, db: healthy }).inject("/api/nope");
  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
});

test("unexpected errors hide their message, client errors keep theirs", async () => {
  const app = buildApp({ authSecret: TEST_SECRET, db: healthy });
  app.get("/boom", () => {
    throw new Error("secret detail");
  });
  app.post("/echo", (request) => request.body);
  const crash = await app.inject("/boom");
  expect(crash.statusCode).toBe(500);
  expect(crash.body).not.toContain("secret detail");
  const badJson = await app.inject({
    method: "POST",
    url: "/echo",
    headers: { "content-type": "application/json" },
    payload: "{",
  });
  expect(badJson.statusCode).toBe(400);
  expect(badJson.json().error.message).toBeTruthy();
});

test("a fan's address comes from the proxy only when there is one, and cannot be faked", async () => {
  const addressSeen = async (trustProxy: boolean) => {
    const app = buildApp({ authSecret: TEST_SECRET, db: healthy, trustProxy });
    app.get("/address", (request) => request.ip);
    const headers = { "x-forwarded-for": "6.6.6.6, 203.0.113.7" };
    return (await app.inject({ url: "/address", remoteAddress: "10.0.0.2", headers })).body;
  };
  expect(await addressSeen(true)).toBe("203.0.113.7");
  expect(await addressSeen(false)).toBe("10.0.0.2");
});
