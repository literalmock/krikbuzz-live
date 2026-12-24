import {
  type Ball,
  BUCKETS,
  type Bucket,
  currentInnings,
  type MatchState,
  nextOver,
  type OverRef,
  pointsFor,
} from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { buildApp } from "../src/app.ts";
import { bowl } from "../src/match/bowl.ts";
import { leaderboard, predict, settle } from "../src/predictions/predictions.ts";
import { createSettler } from "../src/predictions/settler.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  testDb = await createTestDb();
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db });
  await newMatch("demo");
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

const newMatch = (id: string) =>
  testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ($1, 'Home', 'Away', 'live')",
    [id],
  );
async function bowlOne(id = "demo"): Promise<Ball> {
  const client = await testDb.db.connect();
  try {
    return await bowl(client, id);
  } finally {
    client.release();
  }
}
async function matchOf(id = "demo"): Promise<{ state: MatchState; run: number }> {
  return (await app.inject(`/api/matches/${id}`)).json().match;
}
async function upcoming(id = "demo"): Promise<OverRef> {
  const { state, run } = await matchOf(id);
  return nextOver(state, run);
}

let fans = 0;
async function newFan(name = "Fan") {
  const email = `fan${++fans}@example.com`;
  const { rows } = await testDb.db.query<{ id: string }>(
    "INSERT INTO users (email, password_hash, name) VALUES ($1, 'unused', $2) RETURNING id",
    [email, name],
  );
  return rows[0]?.id ?? "";
}
async function signUp(name: string): Promise<string> {
  const payload = { email: `signup${++fans}@example.com`, password: "long enough", name };
  return (await app.inject({ method: "POST", url: "/api/auth/signup", payload })).json().token;
}
const post = (payload: object, token?: string, match = "demo") =>
  app.inject({
    method: "POST",
    url: `/api/matches/${match}/predictions`,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const mine = async (token: string) =>
  (
    await app.inject({
      url: "/api/matches/demo/predictions/me",
      headers: { authorization: `Bearer ${token}` },
    })
  ).json().predictions;

test("the first over can be predicted before the match has begun", async () => {
  const token = await signUp("Early");
  const response = await post({ innings: 1, over: 1, bucket: "6-10" }, token);
  expect(response.statusCode).toBe(201);
  expect(response.json()).toEqual({
    prediction: { run: 1, innings: 1, over: 1, bucket: "6-10", status: "pending", points: null },
  });
  expect((await bowlOne()).run).toBe(1);
  expect(await mine(token)).toEqual([response.json().prediction]);
});

test("refuses bad, late, repeated and anonymous predictions", async () => {
  const token = await signUp("Asha");
  const good = { innings: 1, over: 3, bucket: "0-5" };
  const code = async (payload: object, as: string | undefined = token, match?: string) => {
    const response = await post(payload, as, match);
    return [response.statusCode, response.json().error?.code];
  };
  expect((await post(good)).statusCode).toBe(401);
  expect(await code(good, token, "nope")).toEqual([404, "MATCH_NOT_FOUND"]);
  for (const wrong of [
    { bucket: "5-6" },
    { over: 0 },
    { over: 21 },
    { over: 1.5 },
    { over: "3" },
    { innings: 3 },
    { run: 99 },
  ]) {
    expect(await code({ ...good, ...wrong }), JSON.stringify(wrong)).toEqual([
      400,
      "INVALID_INPUT",
    ]);
  }
  expect(await code({ ...good, over: 1 })).toEqual([409, "PREDICTION_LOCKED"]);
  expect((await post(good, token)).statusCode).toBe(201);
  expect(await code({ ...good, bucket: "11+" })).toEqual([409, "ALREADY_PREDICTED"]);
  expect((await mine(token))[0].bucket).toBe("0-5");
});

test("of many identical predictions sent at once, exactly one is kept", async () => {
  const token = await signUp("Double");
  const { innings, over } = await upcoming();
  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, i) => post({ innings, over, bucket: BUCKETS[i % 3] }, token)),
  );
  const statuses = responses.map((response) => response.statusCode).sort();
  expect(statuses).toEqual([201, ...Array(19).fill(409)]);
  expect(await mine(token)).toHaveLength(1);
});

test("a prediction and an over's first ball are put in order, whichever comes first", async () => {
  await newMatch("race");
  // The first over of a match, then one in the middle of play.
  for (const over of [1, 2]) {
    const [early, late] = [await newFan(), await newFan()];
    const pick = { innings: 1, over, bucket: "0-5" as Bucket, run: 1 };
    // Hold the match's lock, so that the three line up behind it in a known order.
    const holder = await testDb.db.connect();
    await holder.query("BEGIN");
    await holder.query("SELECT 1 FROM matches WHERE id = 'race' FOR UPDATE");
    const first = predict(testDb.db, "race", early, pick);
    await sleep(100);
    const ball = bowlOne("race");
    await sleep(100);
    const second = predict(testDb.db, "race", late, pick);
    await sleep(100);
    await holder.query("COMMIT");
    holder.release();
    expect(await first).toMatchObject({ status: "pending" });
    expect((await ball).over).toBe(over);
    expect(await second).toBe("locked");
    while (currentInnings((await matchOf("race")).state).legalBalls < 6) await bowlOne("race");
  }
});

test("a flood of predictions does not hold up the balls", async () => {
  await newMatch("flood");
  const crowd = await Promise.all(Array.from({ length: 8 }, () => newFan()));
  let flooding = true;
  let sent = 0;
  const flood = crowd.map(async (fan) => {
    while (flooding) {
      await predict(testDb.db, "flood", fan, { innings: 2, over: 20, bucket: "11+" });
      sent++;
    }
  });
  const delays: number[] = [];
  for (let i = 0; i < 100; i++) {
    const from = performance.now();
    await bowlOne("flood");
    delays.push(performance.now() - from);
  }
  flooding = false;
  await Promise.all(flood);
  expect(sent).toBeGreaterThan(200);
  expect(Math.max(...delays)).toBeLessThan(500);
}, 20_000);

test("over two matches, every over is scored once and the leaderboard adds up", async () => {
  await newMatch("full");
  const crowd = await Promise.all(BUCKETS.map((bucket) => newFan(`Always ${bucket}`)));
  const messages: { run: number }[] = [];
  const settler = createSettler({
    db: testDb.db,
    publish: (_id, message) => messages.push(message as { run: number }),
    log: { error: (error) => expect.unreachable(String(error)) },
  });
  const pickAll = (ref: OverRef) =>
    Promise.all(
      crowd.map((fan, i) =>
        predict(testDb.db, "full", fan, { ...ref, bucket: BUCKETS[i] as Bucket }),
      ),
    );
  await pickAll({ run: 1, innings: 1, over: 1 });

  let balls: Ball[] = [];
  let checked = 0;
  while (checked < 2) {
    const ball = await bowlOne("full");
    if (ball.run > checked + 1) {
      balls = [];
      checked++;
      if (checked === 2) break;
    }
    balls.push(ball);
    await settler("full");
    const { state, run } = await matchOf("full");
    // Every fan takes every over the app offers, and the rest of the innings blind.
    await pickAll(nextOver(state, run));
    if (ball.over === 1 && ball.ballInOver === 1 && ball.innings === 1) {
      for (let over = 2; over <= 20; over++) await pickAll({ run, innings: 1, over });
    }
    if (!state.result) continue;

    // Work the points out again from nothing but the balls.
    const totals = new Map<string, number>();
    for (const { innings, over, runs } of balls) {
      const key = `${innings}.${over}`;
      totals.set(key, (totals.get(key) ?? 0) + runs.total);
    }
    const { rows } = await testDb.db.query(
      "SELECT * FROM predictions WHERE match_id = 'full' AND run_no = $1",
      [run],
    );
    expect(rows.length).toBeGreaterThan(80);
    for (const row of rows) {
      const runs = totals.get(`${row.innings}.${row.over}`);
      expect(row).toMatchObject(
        runs === undefined
          ? { status: "void", points: null }
          : { status: "scored", points: pointsFor(row.bucket, runs) },
      );
    }
    const scored = rows.filter((row) => row.status === "scored");
    const board = await leaderboard(testDb.db, "full");
    expect(board?.run).toBe(run);
    expect(board?.leaderboard).toHaveLength(3);
    expect(board?.leaderboard.reduce((sum, row) => sum + row.points, 0)).toBe(
      scored.reduce((sum, row) => sum + row.points, 0),
    );
    expect(messages.at(-1)).toEqual({ type: "leaderboard", ...board });
    // The first over was open to everyone, although each match starts straight after the last.
    expect(rows.filter((row) => row.innings === 1 && row.over === 1)).toHaveLength(3);
    // Scoring again changes nothing.
    expect(await settle(testDb.db, "full")).toBe(0);
    expect(await leaderboard(testDb.db, "full")).toEqual(board);
  }
}, 60_000);

test("ranks by points, then exact hits, and shares a rank when both are equal", async () => {
  await newMatch("ranks");
  await bowlOne("ranks");
  const give = async (name: string, points: number[]) => {
    const fan = await newFan(name);
    for (const [i, value] of points.entries()) {
      await testDb.db.query(
        `INSERT INTO predictions (user_id, match_id, run_no, innings, over, bucket, status, points)
         VALUES ($1, 'ranks', 1, 2, $2, '0-5', 'scored', $3)`,
        [fan, i + 1, value],
      );
    }
  };
  await give("Steady", [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
  await give("Bold", [10, 10, 10]);
  await give("Zoya", [10, 0]);
  await give("Anil", [0, 10]);
  const response = await app.inject("/api/matches/ranks/leaderboard");
  expect(response.json().leaderboard).toEqual([
    { rank: 1, name: "Bold", points: 30, exact: 3, predictions: 3 },
    { rank: 2, name: "Steady", points: 30, exact: 0, predictions: 10 },
    { rank: 3, name: "Anil", points: 10, exact: 1, predictions: 2 },
    { rank: 3, name: "Zoya", points: 10, exact: 1, predictions: 2 },
  ]);
  expect((await app.inject("/api/matches/nope/leaderboard")).statusCode).toBe(404);
});

test("a scoring failure is logged and made good after the next ball", async () => {
  await newMatch("retry");
  await predict(testDb.db, "retry", await newFan(), { innings: 1, over: 1, bucket: "0-5" });
  while (
    currentInnings((await bowlOne("retry").then(() => matchOf("retry"))).state).legalBalls < 6
  );
  const publish = vi.fn();
  const error = vi.fn();
  let broken = true;
  const db = new Proxy(testDb.db, {
    get(target, key) {
      if (key === "query" && broken) return () => Promise.reject(new Error("database is away"));
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const settler = createSettler({ db, publish, log: { error } });
  await settler("retry");
  expect(error).toHaveBeenCalledOnce();
  expect(publish).not.toHaveBeenCalled();
  broken = false;
  await settler("retry");
  expect(publish).toHaveBeenCalledOnce();
});
