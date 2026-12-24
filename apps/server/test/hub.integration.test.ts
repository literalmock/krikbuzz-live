import type { AddressInfo } from "node:net";
import type { Ball } from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { buildApp } from "../src/app.ts";
import { bowl } from "../src/match/bowl.ts";
import { Hub } from "../src/realtime/hub.ts";
import { DEMO_MATCH_ID, startSimulator } from "../src/simulator/runner.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
let hub: Hub;
let base: string;
const silent = { info() {}, error() {} };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const simulate = (intervalMs = 5) =>
  startSimulator({
    db: testDb.db,
    log: silent,
    intervalMs,
    retryMs: 20,
    onBall: (ball) => hub.publishBall(ball),
  });

/** Bowls one ball, and publishes it unless told to lose it. */
async function bowlOne({ publish = true } = {}): Promise<Ball> {
  const client = await testDb.db.connect();
  try {
    const ball = await bowl(client, DEMO_MATCH_ID);
    if (publish) hub.publishBall(ball);
    return ball;
  } finally {
    client.release();
  }
}

function connect(query: string) {
  const socket = new WebSocket(`${base}/ws?${query}`);
  const balls: Ball[] = [];
  socket.on("error", () => {}); // Cutting the line before it opens is part of the test.
  const others: unknown[] = [];
  socket.on("message", (data) => {
    const message = JSON.parse(data.toString());
    if (message.type === "ball") balls.push(message);
    else others.push({ ...message, after: balls.length });
  });
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    socket.on("close", (code, reason) => resolve({ code, reason: reason.toString() })),
  );
  return { socket, balls, others, closed };
}
const seqs = (balls: Ball[]) => balls.map((ball) => ball.seq);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

beforeAll(async () => {
  testDb = await createTestDb();
  hub = new Hub(testDb.db);
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db, hub });
  await app.listen({ host: "127.0.0.1", port: 0 });
  base = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const stop = simulate(0);
  await vi.waitFor(
    async () => {
      const { rows } = await testDb.db.query("SELECT last_seq::int AS n FROM matches");
      expect(rows[0]?.n).toBeGreaterThan(1200); // More than one page of replay.
    },
    { timeout: 20_000, interval: 50 },
  );
  await stop();
}, 30_000);

afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

test("replays every missed ball, then goes live, matching the stored feed exactly", async () => {
  const { socket, balls, others } = connect("matchId=demo&since=0");
  const last = await vi.waitFor(async () => {
    expect(balls.length).toBeGreaterThan(1200);
    return bowlOne();
  });
  await vi.waitFor(() => expect(balls.at(-1)).toEqual(last));
  const stored = (await app.inject("/api/matches/demo/balls?since=0")).json().balls;
  expect(balls).toEqual(stored);
  // Sent once, after the last stored ball and before the first live one.
  expect(others).toEqual([{ type: "ready", after: last.seq - 1 }]);
  socket.close();
});

test("without since, only live balls arrive", async () => {
  const { socket, balls } = connect("matchId=demo");
  await new Promise((resolve) => socket.on("open", resolve));
  await sleep(100);
  expect(balls).toEqual([]);
  const ball = await bowlOne();
  await vi.waitFor(() => expect(balls).toEqual([ball]));
  socket.close();
});

test("fans who keep dropping during fast play never miss, repeat or reorder a ball", async () => {
  const stop = simulate();
  const start = (await bowlOne()).seq;
  const until = Date.now() + 3000;
  const fans = await Promise.all(
    Array.from({ length: 25 }, async () => {
      const received: number[] = [];
      let connections = 0;
      const last = () => received.at(-1) ?? start;
      while (Date.now() < until) {
        const { socket, balls, closed } = connect(`matchId=demo&since=${last()}`);
        connections++;
        await sleep(Math.random() * 120);
        // terminate() cuts the line without a goodbye, like losing signal.
        socket.terminate();
        await closed;
        received.push(...seqs(balls));
        await sleep(Math.random() * 60);
      }
      return { received, connections };
    }),
  );
  await stop();
  for (const { received, connections } of fans) {
    expect(connections).toBeGreaterThan(10);
    expect(received.length).toBeGreaterThan(100);
    expect(received).toEqual(range(start + 1, start + received.length));
  }
}, 15_000);

test("a ball that never reached the hub is fetched before newer ones are sent", async () => {
  const { socket, balls } = connect("matchId=demo");
  await new Promise((resolve) => socket.on("open", resolve));
  await sleep(100);
  const first = (await bowlOne()).seq;
  await bowlOne({ publish: false });
  await bowlOne({ publish: false });
  await bowlOne();
  await bowlOne();
  await vi.waitFor(() => expect(seqs(balls)).toEqual(range(first, first + 4)));
  socket.close();
});

test("refuses bad requests with a reason", async () => {
  expect((await connect("since=1").closed).code).toBe(4400);
  expect((await connect("matchId=demo&since=-1").closed).code).toBe(4400);
  expect(await connect("matchId=nope&since=0").closed).toEqual({
    code: 4404,
    reason: "Match not found",
  });
  const wrongPath = new WebSocket(`${base}/other`);
  const error = await new Promise<Error>((resolve) => wrongPath.on("error", resolve));
  expect(error.message).toContain("404");
});

test("a client that cannot keep up is dropped without holding up the others", async () => {
  const small = new Hub(testDb.db, { maxBuffered: 10 });
  const fake = (bufferedAmount: number) => {
    const sent: string[] = [];
    const close = vi.fn();
    const socket = { OPEN: 1, readyState: 1, bufferedAmount, once() {}, close } as unknown;
    Object.assign(socket as object, { send: (text: string) => sent.push(text) });
    return { socket: socket as WebSocket, sent, close };
  };
  const slow = fake(11);
  const quick = fake(0);
  await small.connect(slow.socket, DEMO_MATCH_ID, null);
  await small.connect(quick.socket, DEMO_MATCH_ID, null);
  small.publishBall(await bowlOne({ publish: false }));
  small.publishBall(await bowlOne({ publish: false }));
  expect(slow.close).toHaveBeenCalledExactlyOnceWith(1013, expect.any(String));
  expect(quick.sent.map((text) => JSON.parse(text).type)).toEqual(["ready", "ball", "ball"]);
});

test("shutting down tells clients and does not hang", async () => {
  const other = buildApp({ authSecret: TEST_SECRET, db: testDb.db, hub: new Hub(testDb.db) });
  await other.listen({ host: "127.0.0.1", port: 0 });
  const { port } = other.server.address() as AddressInfo;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo`);
  const closed = new Promise((resolve) => socket.on("close", resolve));
  await new Promise((resolve) => socket.on("open", resolve));
  await other.close();
  expect(await closed).toBe(1001);
});
