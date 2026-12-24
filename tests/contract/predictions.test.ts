import { randomUUID } from "node:crypto";
import { type MatchState, nextOver } from "@krikbuzz/shared";
import { expect, test } from "vitest";

const baseUrl = process.env.TARGET_URL ?? "http://127.0.0.1:4000";
const api = async (path: string, body?: object, token?: string) => {
  const response = await fetch(new URL(path, baseUrl), {
    method: body ? "POST" : "GET",
    headers: {
      ...(body && { "content-type": "application/json" }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
};

test("a fan predicts a coming over once, and a started over is refused", async () => {
  const signup = await api("/api/auth/signup", {
    email: `contract-${randomUUID()}@example.com`,
    password: "contract-test-password",
    name: "Test",
  });
  const { token } = signup.body;
  const path = "/api/matches/demo/predictions";
  const { match } = (await api("/api/matches/demo")).body as {
    match: { state: MatchState; run: number };
  };
  const { run, innings, over } = nextOver(match.state, match.run);
  const pick = { innings, over, bucket: "6-10", ...(run !== match.run && { run }) };

  expect((await api(path, pick)).status).toBe(401);
  const saved = await api(path, pick, token);
  expect(saved.status).toBe(201);
  expect(saved.body.prediction).toMatchObject({ innings, over, bucket: "6-10", points: null });
  expect((await api(path, { ...pick, bucket: "11+" }, token)).status).toBe(409);
  // The first over of the match has always begun.
  const late = await api(path, { run: match.run, innings: 1, over: 1, bucket: "0-5" }, token);
  expect(late.status).toBe(409);
  expect(late.body.error.code).toBe("PREDICTION_LOCKED");
  expect((await api(path, { ...pick, bucket: "7" }, token)).status).toBe(400);
});

test("anyone can see the leaderboard", async () => {
  const { status, body } = await api("/api/matches/demo/leaderboard");
  expect(status).toBe(200);
  expect(body.leaderboard).toBeInstanceOf(Array);
  expect((await api("/api/matches/nope/leaderboard")).status).toBe(404);
});
