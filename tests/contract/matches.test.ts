import type { Ball } from "@krikbuzz/shared";
import { expect, test } from "vitest";

const baseUrl = process.env.TARGET_URL ?? "http://127.0.0.1:4000";
const get = (path: string) => fetch(new URL(path, baseUrl));
const ballsSince = async (seq: number): Promise<Ball[]> =>
  (await (await get(`/api/matches/demo/balls?since=${seq}`)).json()).balls;

test("GET /api/matches includes the live demo", async () => {
  const { matches } = await (await get("/api/matches")).json();
  expect(matches).toContainEqual(expect.objectContaining({ id: "demo", status: "live" }));
});

test("the demo bowls at least every 3 seconds, with no gap in seq", async () => {
  const { match } = await (await get("/api/matches/demo")).json();
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  const balls = await ballsSince(match.seq);
  expect(balls.length).toBeGreaterThanOrEqual(3);
  expect(balls.map((ball) => ball.seq)).toEqual(balls.map((_, i) => match.seq + 1 + i));
  expect(balls.every((ball) => ball.type === "ball")).toBe(true);
  const times = balls.map((ball) => Date.parse(ball.ts));
  const gaps = times.slice(1).map((time, i) => time - (times[i] ?? 0));
  expect(Math.max(...gaps)).toBeLessThanOrEqual(3000);
}, 20_000);

test("unknown matches and bad input give errors in the shared shape", async () => {
  const missing = await get("/api/matches/does-not-exist/balls?since=0");
  expect(missing.status).toBe(404);
  expect((await missing.json()).error.code).toBeTypeOf("string");
  expect((await get("/api/matches/demo/balls?since=abc")).status).toBe(400);
});

test("innings summaries always have three highlights", async () => {
  const { summaries } = await (await get("/api/matches/demo/summaries")).json();
  expect(summaries).toBeInstanceOf(Array);
  for (const { summary, highlights } of summaries) {
    expect(summary.length).toBeGreaterThan(0);
    expect(highlights).toHaveLength(3);
  }
});
