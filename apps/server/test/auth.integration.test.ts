import { SignJWT, UnsecuredJWT } from "jose";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { hashPassword, verifyPassword } from "../src/auth/password.ts";
import { ensureAdmin } from "../src/auth/users.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  testDb = await createTestDb();
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db });
  await ensureAdmin(testDb.db, "admin@example.com", "admin-password");
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

type Json = Record<string, unknown>;
const post = (url: string, payload?: Json, token?: string, ip = "10.0.0.1") =>
  app.inject({
    method: "POST",
    url,
    remoteAddress: ip,
    ...(payload && { payload }),
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const me = (authorization?: string) =>
  app.inject({ url: "/api/auth/me", headers: authorization ? { authorization } : {} });
const fan = (n: string | number, extra: Json = {}) => ({
  email: `fan${n}@example.com`,
  password: "correct horse",
  name: `Fan ${n}`,
  ...extra,
});

test("a fan signs up, logs in and is recognised", async () => {
  const signup = await post("/api/auth/signup", fan(1, { email: "  Fan1@Example.com " }));
  expect(signup.statusCode).toBe(201);
  const { token, user } = signup.json();
  expect(user).toEqual({
    id: expect.any(String),
    email: "fan1@example.com",
    name: "Fan 1",
    role: "fan",
  });
  expect((await me(`Bearer ${token}`)).json()).toEqual({ user });

  const login = await post("/api/auth/login", {
    email: "FAN1@example.com",
    password: "correct horse",
  });
  expect(login.statusCode).toBe(200);
  expect(login.json().user).toEqual(user);
});

test("a requested role is ignored", async () => {
  const response = await post("/api/auth/signup", fan("sneaky", { role: "admin", id: "1" }));
  expect(response.json().user.role).toBe("fan");
});

test("one account per email, even when requests arrive together", async () => {
  const all = await Promise.all(
    ["twin@example.com", "TWIN@example.com", "twin@example.com"].map((email) =>
      post("/api/auth/signup", fan(2, { email })),
    ),
  );
  expect(all.map((response) => response.statusCode).sort()).toEqual([201, 409, 409]);
  expect(all.find((r) => r.statusCode === 409)?.json().error.code).toBe("EMAIL_TAKEN");
});

test("a failed login does not reveal whether the account exists", async () => {
  const wrong = await post("/api/auth/login", { email: "fan1@example.com", password: "nope" });
  const unknown = await post("/api/auth/login", { email: "ghost@example.com", password: "nope" });
  expect(wrong.statusCode).toBe(401);
  expect(unknown.statusCode).toBe(401);
  expect(wrong.body).toBe(unknown.body);
});

test("rejects bad input with a clear message", async () => {
  const bad: [Json | undefined, string][] = [
    [undefined, ""],
    [fan(3, { email: "not-an-email" }), "email"],
    [fan(3, { password: "short" }), "password"],
    [fan(3, { name: "   " }), "name"],
    [fan(3, { name: "Ad\u200bmin" }), "name"],
    [fan(3, { email: { $ne: null } }), "email"],
  ];
  for (const [payload, field] of bad) {
    const response = await post("/api/auth/signup", payload);
    expect(response.statusCode, JSON.stringify(payload)).toBe(400);
    expect(response.json().error.code).toBe("INVALID_INPUT");
    expect(response.json().error.message).toContain(field);
  }
});

test("refuses forged, altered, expired and orphaned tokens", async () => {
  const { token, user } = (await post("/api/auth/signup", fan("token"))).json();
  const key = (secret: string) => new TextEncoder().encode(secret);
  const sign = (secret: string, expires: string) =>
    new SignJWT()
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("krikbuzz")
      .setSubject(user.id)
      .setExpirationTime(expires)
      .sign(key(secret));
  expect((await me(`Bearer ${await sign(TEST_SECRET, "1h")}`)).statusCode).toBe(200);

  const [header, payload, signature] = token.split(".");
  const refused = [
    undefined,
    "",
    token,
    "Bearer",
    "Bearer nonsense",
    `Bearer ${header}.${payload}x.${signature}`,
    `Bearer ${await sign("another-secret-another-secret-12345", "1h")}`,
    `Bearer ${await sign(TEST_SECRET, "-1m")}`,
    `Bearer ${new UnsecuredJWT().setSubject(user.id).setIssuer("krikbuzz").setExpirationTime("1h").encode()}`,
  ];
  for (const authorization of refused) {
    const response = await me(authorization);
    expect(response.statusCode, authorization).toBe(401);
    expect(response.json().error.code).toBe("UNAUTHENTICATED");
  }

  await testDb.db.query("DELETE FROM users WHERE id = $1", [user.id]);
  expect((await me(`Bearer ${token}`)).statusCode).toBe(401);
});

test("only an admin can use /simulate, and a role change applies at once", async () => {
  const url = "/api/matches/demo/simulate";
  expect((await post(url)).statusCode).toBe(401);

  const { token, user } = (await post("/api/auth/signup", fan("role"))).json();
  const refused = await post(url, undefined, token);
  expect(refused.statusCode).toBe(403);
  expect(refused.json().error.code).toBe("FORBIDDEN");
  // Refused before the body is read, so a broken one does not change the answer.
  const broken = await app.inject({
    method: "POST",
    url,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    payload: "{",
  });
  expect(broken.statusCode).toBe(403);

  await testDb.db.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);
  expect((await post(url, undefined, token)).statusCode).toBe(200);
  await testDb.db.query("UPDATE users SET role = 'fan' WHERE id = $1", [user.id]);
  expect((await post(url, undefined, token)).statusCode).toBe(403);
});

test("the seeded admin can use /simulate, with or without a body", async () => {
  const credentials = { email: "admin@example.com", password: "admin-password" };
  const { token, user } = (await post("/api/auth/login", credentials)).json();
  expect(user.role).toBe("admin");
  const url = "/api/matches/demo/simulate";
  expect((await post(url, {}, token)).json()).toMatchObject({ matchId: "demo" });
  const emptyJson = await app.inject({
    method: "POST",
    url,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  expect(emptyJson.statusCode).toBe(200);
  expect((await post("/api/matches/nope/simulate", {}, token)).statusCode).toBe(404);
});

test("configuring an admin takes over an existing account with that email", async () => {
  await post("/api/auth/signup", fan("early"));
  await ensureAdmin(testDb.db, "fanearly@example.com", "new-password");
  const login = (password: string) =>
    post("/api/auth/login", { email: "fanearly@example.com", password });
  expect((await login("correct horse")).statusCode).toBe(401);
  expect((await login("new-password")).json().user.role).toBe("admin");
});

test("password guessing is stopped, without locking out the owner elsewhere", async () => {
  await post("/api/auth/signup", fan("target"));
  const guess = (password: string, ip: string) =>
    post("/api/auth/login", { email: "fantarget@example.com", password }, undefined, ip);
  const guesses = await Promise.all(
    Array.from({ length: 15 }, (_, i) => guess(`guess ${i}`, "10.9.9.9")),
  );
  const codes = guesses.map((response) => response.statusCode);
  expect(codes.filter((code) => code === 401)).toHaveLength(10);
  const limited = guesses.find((response) => response.statusCode === 429);
  expect(limited?.json().error.code).toBe("RATE_LIMITED");
  expect(Number(limited?.headers["retry-after"])).toBeGreaterThan(0);
  expect((await guess("correct horse", "10.9.9.9")).statusCode).toBe(429);
  expect((await guess("correct horse", "10.0.0.1")).statusCode).toBe(200);
});

test("passwords are stored as salted argon2id hashes and never returned", async () => {
  const response = await post("/api/auth/signup", fan("hash"));
  expect(response.body).not.toMatch(/argon2|correct horse|password/);
  const { rows } = await testDb.db.query("SELECT password_hash FROM users");
  expect(rows.every((row) => row.password_hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"))).toBe(
    true,
  );
  const [a, b] = await Promise.all([hashPassword("same"), hashPassword("same")]);
  expect(a).not.toBe(b);
  expect(await verifyPassword("same", a)).toBe(true);
  expect(await verifyPassword("Same", a)).toBe(false);
});
