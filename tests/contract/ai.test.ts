import { randomUUID } from "node:crypto";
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

test("ask answers from the match and admits what it cannot know", async () => {
  const signup = await api("/api/auth/signup", {
    email: `contract-${randomUUID()}@example.com`,
    password: "contract-test-password",
    name: "Test",
  });
  const { token } = signup.body;
  const path = "/api/matches/demo/ask";
  expect((await api(path, { question: "Top scorer?" })).status).toBe(401);
  expect((await api(path, { question: "" }, token)).status).toBe(400);
  const score = await api(path, { question: "What's the score?" }, token);
  expect(score.status).toBe(200);
  expect(score.body.answer).toMatch(/\d+\/\d+/);
  const unknown = await api(path, { question: "Who won the toss?" }, token);
  expect(unknown.status).toBe(200);
  expect(unknown.body.answer).toMatch(/^(?:That is not recorded|I am too busy)/);
}, 15_000);

test("every ball has a line of commentary", async () => {
  const seq = (await api("/api/matches/demo")).body.match.seq;
  const { body } = await api(`/api/matches/demo/commentary?since=${Math.max(0, seq - 3)}`);
  expect(body.commentary.length).toBeGreaterThanOrEqual(Math.min(3, seq));
  for (const line of body.commentary) {
    expect(line).toEqual({
      seq: expect.any(Number),
      text: expect.stringMatching(/\w/),
      source: expect.stringMatching(/^(?:ai|template)$/),
    });
  }
});
