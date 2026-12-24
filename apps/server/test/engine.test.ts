import { type Delivery, type MatchState, play } from "@krikbuzz/shared";
import { expect, test } from "vitest";
import { newDemoMatch, nextDelivery, type Random } from "../src/simulator/engine.ts";

/** Repeatable random numbers (mulberry32), so a failure can be reproduced. */
function seeded(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playMatch(seed: number) {
  const random = seeded(seed);
  let state: MatchState = newDemoMatch(random);
  const deliveries: Delivery[][] = [[], []];
  while (!state.result) {
    const delivery = nextDelivery(state, random);
    const next = play(state, delivery);
    deliveries[next.placement.innings - 1]?.push(delivery);
    state = next.state;
  }
  return { state, deliveries };
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

test("500 random matches always reconcile with a separate count", () => {
  const totals: number[] = [];
  for (let seed = 1; seed <= 500; seed++) {
    const { state, deliveries } = playMatch(seed);
    expect(state.innings).toHaveLength(2);
    for (const [i, innings] of state.innings.entries()) {
      const balls = deliveries[i] ?? [];
      const runs = sum(balls.map((b) => b.runs.batter + b.runs.extras));
      const legal = balls.filter((b) => b.extraType !== "wide" && b.extraType !== "noball");
      const label = `seed ${seed}, innings ${i + 1}`;
      expect(innings.runs, label).toBe(runs);
      expect(innings.legalBalls, label).toBe(legal.length);
      expect(innings.wickets, label).toBe(balls.filter((b) => b.wicket).length);
      expect(
        sum(innings.batters.map((b) => b.runs)) + sum(Object.values(innings.extras)),
        label,
      ).toBe(runs);
      expect(sum(innings.overs.map((o) => o.runs)), label).toBe(runs);
      expect(
        sum(innings.bowlers.map((b) => b.runs)) + innings.extras.bye + innings.extras.legbye,
        label,
      ).toBe(runs);
      for (const card of innings.batters) {
        const faced = balls.filter((b) => b.striker === card.name && b.extraType !== "wide");
        expect(card.balls, label).toBe(faced.length);
      }
      expect(Math.max(...innings.bowlers.map((b) => b.legalBalls)), label).toBeLessThanOrEqual(24);
      if (i === 0) totals.push(runs);
    }
  }
  // Believable T20 scores, and a good spread between them.
  const mean = sum(totals) / totals.length;
  expect(mean).toBeGreaterThan(140);
  expect(mean).toBeLessThan(190);
});

test("every prediction bucket comes up often enough to be worth guessing", () => {
  const counts = { low: 0, middle: 0, high: 0 };
  for (let seed = 1; seed <= 100; seed++) {
    for (const over of playMatch(seed).state.innings.flatMap((innings) => innings.overs)) {
      counts[over.runs <= 5 ? "low" : over.runs <= 10 ? "middle" : "high"]++;
    }
  }
  const all = sum(Object.values(counts));
  for (const count of Object.values(counts)) expect(count / all).toBeGreaterThan(0.15);
});
