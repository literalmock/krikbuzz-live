import type { Ball } from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { Prompt } from "../src/ai/ask-json.ts";
import { buildApp } from "../src/app.ts";
import { createAsker, REFUSALS, UNAVAILABLE } from "../src/ask/ask.ts";
import { writeCommentary } from "../src/commentary/worker.ts";
import { bowl } from "../src/match/bowl.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
let token: string;
let reply: unknown = null;
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

beforeAll(async () => {
  testDb = await createTestDb();
  const asker = createAsker(testDb.db, async () => reply);
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db, asker });
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ('demo', 'A', 'B', 'live')",
  );
  token = await signUp();
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

let fans = 0;
async function signUp(): Promise<string> {
  const payload = { email: `fan${++fans}@example.com`, password: "long enough", name: "Asha" };
  return (await app.inject({ method: "POST", url: "/api/auth/signup", payload })).json().token;
}
async function bowlSome(count: number): Promise<Ball[]> {
  const client = await testDb.db.connect();
  const balls: Ball[] = [];
  for (let i = 0; i < count; i++) balls.push(await bowl(client, "demo"));
  client.release();
  return balls;
}
const ask = (question: unknown, as: string | null = token, match = "demo") =>
  app.inject({
    method: "POST",
    url: `/api/matches/${match}/ask`,
    payload: { question },
    headers: as ? { authorization: `Bearer ${as}` } : {},
  });
const lines = async (since = 0) =>
  (await app.inject(`/api/matches/demo/commentary?since=${since}`)).json().commentary;

/** Says something true about any ball, except those whose score is in `lies`. */
const honest =
  (lies: Set<number> = new Set()) =>
  async ({ user }: Prompt) => ({
    lines: (
      JSON.parse(user) as { id: number; bowler: string; batter: string; result: string }[]
    ).map(({ id, bowler, batter, result }) => ({
      id,
      text: lies.has(id) ? "Kohli hits it for 999." : `${bowler} to ${batter}. ${result}`,
    })),
  });

test("ask before the first ball", async () => {
  expect((await ask("Top scorer?")).json()).toEqual({ answer: "The match has not started yet." });
});

test("every ball has a plain line at once, and an AI line once one is written", async () => {
  const balls = await bowlSome(10);
  expect(await lines()).toHaveLength(10);
  expect((await lines()).every((line: { source: string }) => line.source === "template")).toBe(
    true,
  );

  const sent: { seq: number; text: string }[] = [];
  const publish = (_id: string, message: object) => void sent.push(message as never);
  const { db } = testDb;
  const options = { db, publish, log };
  // The newest come first, so the fans' feed is never far behind.
  expect(await writeCommentary({ ...options, ask: honest(new Set([0])) })).toBe(7);
  expect(sent.map(({ seq }) => seq)).toEqual([9, 8, 7, 6, 5, 4, 3]);
  expect(sent[0]).toEqual({
    type: "commentary",
    seq: 9,
    source: "ai",
    text: expect.stringContaining(balls[8]?.striker.split(" ")[1] ?? ""),
  });
  // The refused one is tried again, together with those that had to wait.
  expect(await writeCommentary({ ...options, ask: honest() })).toBe(3);
  expect(await writeCommentary({ ...options, ask: honest() })).toBe(0);
  const all = await lines();
  expect(all.map(({ seq }: { seq: number }) => seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(all.every((line: { source: string }) => line.source === "ai")).toBe(true);
  expect(await lines(8)).toEqual(all.slice(8));
});

test("a failing AI loses nothing, and hopeless lines are given up after five tries", async () => {
  await bowlSome(1);
  const options = { db: testDb.db, publish: vi.fn(), log };
  const down = () => Promise.reject(new Error("down"));
  for (let i = 0; i < 6; i++) {
    await expect(writeCommentary({ ...options, ask: down })).rejects.toThrow("down");
  }
  const liar = vi.fn(honest(new Set([0])));
  for (let i = 0; i < 7; i++) await writeCommentary({ ...options, ask: liar });
  expect(liar).toHaveBeenCalledTimes(5);
  expect(options.publish).not.toHaveBeenCalled();
  expect((await lines(10))[0]).toMatchObject({ seq: 11, source: "template" });
});

test("commentary refuses unknown matches and a bad since", async () => {
  expect((await app.inject("/api/matches/nope/commentary")).statusCode).toBe(404);
  expect((await app.inject("/api/matches/demo/commentary?since=x")).statusCode).toBe(400);
});

test("ask answers from the match, refuses the rest, and survives a confused AI", async () => {
  const { match } = (await app.inject("/api/matches/demo")).json();
  const { runs, wickets } = match.score;
  // Without a usable reply, common questions are still answered.
  expect((await ask("What's the score?")).json().answer).toContain(`${runs}/${wickets}`);
  expect((await ask("Something else entirely")).json()).toEqual({ answer: UNAVAILABLE });
  reply = { answer: "It is a T20 match with 20 overs for each side.", sources: [1] };
  expect((await ask("What format is this?")).json()).toEqual({
    answer: "It is a T20 match with 20 overs for each side.",
  });
  reply = { reason: "not_recorded" };
  expect((await ask("Who won the toss?")).json()).toEqual({ answer: REFUSALS.not_recorded });
});

test("ask accepts a short conversation only", async () => {
  const fan = await signUp();
  const send = (history: unknown) =>
    app.inject({
      method: "POST",
      url: "/api/matches/demo/ask",
      payload: { question: "And who bowled it?", history },
      headers: { authorization: `Bearer ${fan}` },
    });
  const past = { question: "Q", answer: "A" };
  expect((await send([past])).statusCode).toBe(200);
  for (const bad of ["x", [{ question: "Q" }], Array(6).fill(past)]) {
    expect((await send(bad)).statusCode).toBe(400);
  }
});

test("ask needs a login, a real question, a real match and some patience", async () => {
  expect((await ask("Top scorer?", null)).statusCode).toBe(401);
  for (const question of ["", "  ", "x".repeat(301), 5, null]) {
    expect((await ask(question)).statusCode).toBe(400);
  }
  expect((await ask("Top scorer?", token, "nope")).statusCode).toBe(404);
  const eager = await signUp();
  for (let i = 0; i < 10; i++) expect((await ask("Top scorer?", eager)).statusCode).toBe(200);
  const refused = await ask("Top scorer?", eager);
  expect(refused.statusCode).toBe(429);
  expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
});
