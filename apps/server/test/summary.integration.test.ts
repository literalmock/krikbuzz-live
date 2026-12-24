import type { Ball, InningsSummary } from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { AskJson, Prompt } from "../src/ai/ask-json.ts";
import { buildApp } from "../src/app.ts";
import { bowl } from "../src/match/bowl.ts";
import { endsInnings } from "../src/summary/summaries.ts";
import { writeSummary } from "../src/summary/writer.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
beforeAll(async () => {
  testDb = await createTestDb();
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db });
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ('demo', 'A', 'B', 'live')",
  );
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

async function bowlUntil(done: (ball: Ball) => boolean): Promise<Ball> {
  const client = await testDb.db.connect();
  try {
    for (;;) {
      const ball = await bowl(client, "demo");
      if (done(ball)) return ball;
    }
  } finally {
    client.release();
  }
}
const summaries = async (): Promise<InningsSummary[]> =>
  (await app.inject("/api/matches/demo/summaries")).json().summaries;

/** Repeats facts word for word, which is always true. */
const honest: AskJson = async ({ user }: Prompt) => {
  const facts = user.split("\n").map((line) => line.replace(/^\d+\. /, ""));
  const use = (n: number) => ({ text: facts[n - 1], sources: [n] });
  return { summary: use(2), highlights: [use(4), use(5), use(6)] };
};

test("each innings gets a plain summary with its last ball, and then an AI one", async () => {
  expect(await summaries()).toEqual([]);
  const last = await bowlUntil(endsInnings);
  const [plain] = await summaries();
  expect(plain).toMatchObject({
    run: 1,
    innings: 1,
    battingTeam: last.battingTeam,
    score: `${last.score.runs}/${last.score.wickets}`,
    source: "template",
  });
  expect(plain?.summary).toContain(`${last.battingTeam} made ${plain?.score}`);
  expect(plain?.highlights).toHaveLength(3);

  const publish = vi.fn();
  const options = { db: testDb.db, publish, log: { warn: vi.fn() } };
  expect(await writeSummary({ ...options, ask: honest })).toBe(true);
  const [written] = await summaries();
  expect(written).toMatchObject({ run: 1, innings: 1, source: "ai" });
  expect(written?.summary).toContain(plain?.score);
  expect(publish).toHaveBeenCalledExactlyOnceWith("demo", { type: "innings_summary", ...written });
  expect(await writeSummary({ ...options, ask: honest })).toBe(false);
});

test("the second innings tells who won, also once the next match has begun", async () => {
  await bowlUntil((ball) => ball.run === 2);
  const [second, first] = await summaries();
  expect(first).toMatchObject({ run: 1, innings: 1 });
  expect(second).toMatchObject({ run: 1, innings: 2, source: "template" });
  expect(second?.summary).toMatch(/won by|tied/);
});

test("a false summary is never shown, and is given up after five tries", async () => {
  const [before] = await summaries();
  const warn = vi.fn();
  const publish = vi.fn();
  const options = { db: testDb.db, publish, log: { warn } };
  const true3 = ["one", "two", "three"].map((n) => ({
    text: `They batted on, part ${n}`,
    sources: [1],
  }));
  const replies = [
    { summary: { text: "They raced to 999 runs in the end.", sources: [2] }, highlights: true3 },
    { summary: { text: "A cover drive settled it at last.", sources: [2] }, highlights: true3 },
    { summary: { text: "They batted for a long time.", sources: [2] }, highlights: true3.slice(1) },
    {
      summary: { text: "They batted for a long time.", sources: [2] },
      highlights: Array(3).fill(true3[0]),
    },
    { text: "Hello" },
  ];
  const ask = vi.fn(async () => replies[ask.mock.calls.length - 1]);
  for (let i = 0; i < 7; i++) expect(await writeSummary({ ...options, ask })).toBe(false);
  expect(ask).toHaveBeenCalledTimes(5);
  expect(publish).not.toHaveBeenCalled();
  expect((await summaries())[0]).toEqual(before);
});

test("an unknown match has no summaries", async () => {
  expect((await app.inject("/api/matches/nope/summaries")).statusCode).toBe(404);
});
