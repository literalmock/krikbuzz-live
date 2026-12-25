import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";

const baseUrl = process.env.TARGET_URL ?? "http://127.0.0.1:4000";
const { ADMIN_EMAIL, ADMIN_PASSWORD, DEMO_FAN_EMAIL, DEMO_FAN_PASSWORD } = process.env;

const post = (path: string, body?: object, token?: string) =>
  fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: {
      ...(body && { "content-type": "application/json" }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });

test("sign up, log in, and be refused admin actions", async () => {
  const email = `contract-${randomUUID()}@example.com`;
  const password = "contract-test-password";
  const signup = await post("/api/auth/signup", { email, password, name: "Test", role: "admin" });
  expect(signup.ok).toBe(true);
  expect(await signup.json()).toMatchObject({
    token: expect.any(String),
    user: { email, name: "Test", role: "fan" },
  });
  expect((await post("/api/auth/signup", { email, password, name: "Test" })).status).toBe(409);
  expect((await post("/api/auth/login", { email, password: "wrong" })).status).toBe(401);

  const login = await post("/api/auth/login", { email, password });
  expect(login.status).toBe(200);
  const { token } = await login.json();
  expect((await post("/api/matches/demo/simulate")).status).toBe(401);
  expect((await post("/api/matches/demo/simulate", undefined, token)).status).toBe(403);
});

test.skipIf(!ADMIN_EMAIL || !ADMIN_PASSWORD)("an admin can call /simulate", async () => {
  const login = await post("/api/auth/login", { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  const { token, user } = await login.json();
  expect(user.role).toBe("admin");
  const response = await post("/api/matches/demo/simulate", undefined, token);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ matchId: "demo", status: "running" });
});

test.skipIf(!DEMO_FAN_EMAIL || !DEMO_FAN_PASSWORD)("the demo fan can log in", async () => {
  const login = await post("/api/auth/login", {
    email: DEMO_FAN_EMAIL,
    password: DEMO_FAN_PASSWORD,
  });
  expect(login.status).toBe(200);
  expect((await login.json()).user.role).toBe("fan");
});
