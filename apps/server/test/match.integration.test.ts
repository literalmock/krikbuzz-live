import { applyBall, type Ball, type MatchState, newMatch } from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { buildApp } from "../src/app.ts";
import { bowl } from "../src/match/bowl.ts";
import { DEMO_MATCH_ID, startSimulator } from "../src/simulator/runner.ts";
import { AWAY, HOME } from "../src/simulator/teams.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
const silent = { info() {}, error() {} };

beforeAll(async () => {
  testDb = await createTestDb();
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db });
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ($1, $2, $3, 'live')",
    [DEMO_MATCH_ID, HOME.name, AWAY.name],
  );
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

const balls = async (since?: number | string) => {
  const query = since === undefined ? "" : `?since=${since}`;
  return (await app.inject(`/api/matches/demo/balls${query}`)).json().balls as Ball[];
};
const snapshot = async () => (await app.inject("/api/matches/demo")).json().match;

test("before the first ball there is an empty feed, not an error", async () => {
  expect(await balls(0)).toEqual([]);
  expect(await snapshot()).toMatchObject({ seq: 0, score: null, state: null });
});

test("balls are stored in sequence and replay to the stored scoreboard, across runs", async () => {
  const client = await testDb.db.connect();
  const bowled: Ball[] = [];
  try {
    // More than two full matches, and more than one page of replay.
    while ((bowled.at(-1)?.run ?? 0) < 6) bowled.push(await bowl(client, DEMO_MATCH_ID));
  } finally {
    client.release();
  }
  expect(bowled.length).toBeGreaterThan(1000);
  expect(bowled.map((ball) => ball.seq)).toEqual(bowled.map((_, i) => i + 1));
  expect(await balls(0)).toEqual(bowled);
  expect(await balls()).toEqual(bowled);
  expect(await balls(bowled.length - 3)).toEqual(bowled.slice(-3));
  expect(await balls(bowled.length + 50)).toEqual([]);

  const { rows } = await testDb.db.query<{ run_no: number; state: MatchState }>(
    "SELECT run_no, state FROM match_runs ORDER BY run_no",
  );
  expect(rows).toHaveLength(6);
  for (const { run_no, state } of rows) {
    const replayed = bowled
      .filter((ball) => ball.run === run_no)
      .reduce(applyBall, newMatch(...state.teams));
    expect(replayed).toEqual(state);
  }
  expect(await snapshot()).toMatchObject({ seq: bowled.length, score: bowled.at(-1)?.score });
  expect((await snapshot()).previousResult).toEqual(rows[4]?.state.result);
}, 30_000);

test("a failed ball leaves no trace", async () => {
  const before = await snapshot();
  const client = await testDb.db.connect();
  const failing = () => {
    throw new Error("boom");
  };
  await expect(bowl(client, DEMO_MATCH_ID, failing)).rejects.toThrow("boom");
  client.release();
  expect(await snapshot()).toEqual(before);
});

test("rejects bad input", async () => {
  for (const since of ["-1", "abc", "1.5", "", "99999999999999999999"]) {
    const response = await app.inject(`/api/matches/demo/balls?since=${since}`);
    expect(response.statusCode, since).toBe(400);
    expect(response.json().error.code).toBe("INVALID_SINCE");
  }
  expect((await app.inject("/api/matches/nope")).statusCode).toBe(404);
  expect((await app.inject("/api/matches/nope/balls")).statusCode).toBe(404);
});

test("only one simulator bowls, and another takes over without a gap", async () => {
  const seen: { by: string; seq: number }[] = [];
  const start = (by: string) =>
    startSimulator({
      db: testDb.db,
      log: silent,
      intervalMs: 10,
      retryMs: 20,
      onBall: ({ seq }) => seen.push({ by, seq }),
    });
  const first = (await snapshot()).seq + 1;
  const stopA = start("a");
  await vi.waitFor(() => expect(seen.length).toBeGreaterThan(5));
  const stopB = start("b");
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(new Set(seen.map((ball) => ball.by))).toEqual(new Set(["a"]));
  await stopA();
  await vi.waitFor(() => expect(seen.at(-1)?.by).toBe("b"));
  await stopB();
  expect(seen.map((ball) => ball.seq)).toEqual(seen.map((_, i) => first + i));
});

test("the simulator recovers when its database connection is cut", async () => {
  const seen: number[] = [];
  const stop = startSimulator({
    db: testDb.db,
    log: silent,
    intervalMs: 10,
    retryMs: 20,
    onBall: ({ seq }) => seen.push(seq),
  });
  await vi.waitFor(() => expect(seen.length).toBeGreaterThan(2));
  await testDb.db.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE datname = current_database() AND pid <> pg_backend_pid()
       AND pid IN (SELECT pid FROM pg_locks WHERE locktype = 'advisory')`,
  );
  const count = seen.length;
  await vi.waitFor(() => expect(seen.length).toBeGreaterThan(count + 3));
  await stop();
  // The stored feed stays gapless even if a ball was cut off mid-way.
  const stored = await balls((seen[0] ?? 1) - 1);
  expect(stored.map((ball) => ball.seq)).toEqual(stored.map((_, i) => (seen[0] ?? 0) + i));
});
