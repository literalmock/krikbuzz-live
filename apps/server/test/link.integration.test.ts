import { randomUUID } from "node:crypto";
import { type AddressInfo, createServer, connect as dial, type Socket } from "node:net";
import type { Ball } from "@krikbuzz/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { buildApp } from "../src/app.ts";
import { bowl } from "../src/match/bowl.ts";
import { Hub } from "../src/realtime/hub.ts";
import { createLink } from "../src/realtime/link.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

const REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:6380";
const NOWHERE = "redis://127.0.0.1:1";
let testDb: Awaited<ReturnType<typeof createTestDb>>;
const cleanup: (() => Promise<unknown>)[] = [];

beforeAll(async () => {
  testDb = await createTestDb();
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ('demo', 'A', 'B', 'live')",
  );
});
afterAll(async () => {
  for (const step of cleanup.reverse()) await step();
  await testDb?.drop();
});

/** One server, as index.ts puts it together. */
async function startServer(redisUrl: string, scope: string) {
  const hub = new Hub(testDb.db);
  const log = { info: vi.fn(), warn: vi.fn() };
  const link = createLink({ hub, redisUrl, scope, log });
  const app = buildApp({ authSecret: TEST_SECRET, db: testDb.db, hub, link });
  await app.listen({ host: "127.0.0.1", port: 0 });
  cleanup.push(
    () => link.close(),
    () => app.close(),
  );
  const { port } = app.server.address() as AddressInfo;
  if (redisUrl === REDIS_URL) await vi.waitFor(() => expect(log.info).toHaveBeenCalled());
  return { link, app, log, url: `ws://127.0.0.1:${port}/ws?matchId=demo` };
}
async function watch(url: string) {
  const socket = new WebSocket(url);
  const messages: { type: string; seq?: number; text?: string }[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(data.toString())));
  await vi.waitFor(() => expect(messages[0]).toEqual({ type: "ready" }));
  cleanup.push(async () => socket.terminate());
  return {
    messages,
    seqs: () => messages.filter(({ type }) => type === "ball").map(({ seq }) => seq),
  };
}
async function bowlOne(): Promise<Ball> {
  const client = await testDb.db.connect();
  try {
    return await bowl(client, "demo");
  } finally {
    client.release();
  }
}
let fans = 0;
async function signUp({ app }: Awaited<ReturnType<typeof startServer>>): Promise<string> {
  const payload = { email: `fan${++fans}@example.com`, password: "long enough", name: "Asha" };
  return (await app.inject({ method: "POST", url: "/api/auth/signup", payload })).json().token;
}
const chat = ({ app }: Awaited<ReturnType<typeof startServer>>, token: string, text = "Hello") =>
  app.inject({
    method: "POST",
    url: "/api/matches/demo/chat",
    payload: { text },
    headers: { authorization: `Bearer ${token}` },
  });

test("fans of two servers get the same balls and chat, each once and in order", async () => {
  const scope = randomUUID();
  const [one, two] = [await startServer(REDIS_URL, scope), await startServer(REDIS_URL, scope)];
  const stranger = await startServer(REDIS_URL, randomUUID());
  const [a, b, other] = [await watch(one.url), await watch(two.url), await watch(stranger.url)];
  const bowled: number[] = [];
  for (let i = 0; i < 30; i++) {
    const ball = await bowlOne();
    // As when the simulator moves from one server to the other.
    (i < 15 ? one : two).link.publishBall(ball);
    bowled.push(ball.seq);
  }
  await vi.waitFor(() => {
    expect(a.seqs()).toEqual(bowled);
    expect(b.seqs()).toEqual(bowled);
  });
  const token = await signUp(one);
  await chat(one, token, "From one");
  await chat(two, token, "From two");
  const said = (fan: typeof a) =>
    fan.messages.filter(({ type }) => type === "chat").map(({ text }) => text);
  await vi.waitFor(() => {
    expect(said(a)).toEqual(["From one", "From two"]);
    expect(said(b)).toEqual(["From one", "From two"]);
  });
  // A server with another database on the same Redis hears nothing.
  expect(said(other)).toEqual([]);
});

test("a fan cannot get around a limit by switching servers", async () => {
  const scope = randomUUID();
  const servers = [await startServer(REDIS_URL, scope), await startServer(REDIS_URL, scope)];
  const token = await signUp(servers[0] as (typeof servers)[0]);
  const all = await Promise.all(
    Array.from({ length: 12 }, (_, i) => chat(servers[i % 2] as (typeof servers)[0], token)),
  );
  const codes = all.map(({ statusCode }) => statusCode);
  expect(codes.filter((code) => code === 201)).toHaveLength(5);
  expect(codes.filter((code) => code === 429)).toHaveLength(7);
  const wait = Number(all.find(({ statusCode }) => statusCode === 429)?.headers["retry-after"]);
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThanOrEqual(10);
});

test("a shared limit lets go when its window has passed, and can be reset", async () => {
  const { link } = await startServer(REDIS_URL, randomUUID());
  const limiter = link.limiter("test", 2, 300);
  expect([await limiter.attempt("a"), await limiter.attempt("a")]).toEqual([0, 0]);
  expect(await limiter.attempt("a")).toBe(1);
  expect(await limiter.attempt("b")).toBe(0);
  await vi.waitFor(async () => expect(await limiter.attempt("a")).toBe(0));
  await limiter.attempt("a");
  await limiter.reset("a");
  expect(await limiter.attempt("a")).toBe(0);
});

test("without Redis, balls still reach both servers and limits still hold", async () => {
  const scope = randomUUID();
  const [one, two] = [await startServer(NOWHERE, scope), await startServer(NOWHERE, scope)];
  const [a, b] = [await watch(one.url), await watch(two.url)];
  const bowled: number[] = [];
  for (let i = 0; i < 5; i++) {
    const ball = await bowlOne();
    one.link.publishBall(ball);
    bowled.push(ball.seq);
  }
  await vi.waitFor(() => expect(a.seqs()).toEqual(bowled));
  // The other server finds them in the database.
  await vi.waitFor(() => expect(b.seqs()).toEqual(bowled), { timeout: 3000 });

  const token = await signUp(two);
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await chat(two, token)).statusCode);
  expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
  // One warning, not one for each attempt to connect.
  expect(two.log.warn.mock.calls.length).toBeLessThanOrEqual(2);
});

test("when Redis goes away and comes back, no ball is lost and fans are told to reload", async () => {
  // Stands between one server and Redis, so that the line can be cut.
  const sockets = new Set<Socket>();
  const { hostname, port } = new URL(REDIS_URL);
  let up = true;
  const proxy = createServer((near) => {
    if (!up) return near.destroy();
    const far = dial(Number(port), hostname);
    for (const socket of [near, far]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => {
        near.destroy();
        far.destroy();
      });
    }
    near.pipe(far).pipe(near);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  cleanup.push(async () => proxy.close());
  const proxied = `redis://127.0.0.1:${(proxy.address() as AddressInfo).port}`;

  const scope = randomUUID();
  const [one, two] = [await startServer(REDIS_URL, scope), await startServer(proxied, scope)];
  await vi.waitFor(() => expect(two.log.info).toHaveBeenCalledTimes(1));
  const fan = await watch(two.url);
  const bowled: number[] = [];
  const play = async () => {
    const ball = await bowlOne();
    one.link.publishBall(ball);
    bowled.push(ball.seq);
  };
  await play();
  await vi.waitFor(() => expect(fan.seqs()).toEqual(bowled));

  up = false;
  for (const socket of sockets) socket.destroy();
  await play();
  await play();
  await vi.waitFor(() => expect(fan.seqs()).toEqual(bowled), { timeout: 7000 });
  expect(fan.messages.some(({ type }) => type === "reload")).toBe(false);

  up = true;
  await vi.waitFor(() => expect(fan.messages.some(({ type }) => type === "reload")).toBe(true), {
    timeout: 7000,
  });
  one.link.publish("demo", { type: "chat", text: "Back again" });
  await vi.waitFor(() => expect(fan.messages.at(-1)?.text).toBe("Back again"));
  await play();
  await vi.waitFor(() => expect(fan.seqs()).toEqual(bowled));
}, 20_000);
