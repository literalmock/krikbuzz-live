/* A match played by the simulator from a fixed seed, so every run of a check sees the same one. */
import { type Ball, type Delivery, type MatchState, play } from "@krikbuzz/shared";
import { newDemoMatch, nextDelivery } from "../../apps/server/src/simulator/engine.ts";

/** Small and repeatable (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plays up to `count` balls, or the whole match. */
export function sampleMatch(count = Number.POSITIVE_INFINITY, seed = 7) {
  const random = seeded(seed);
  let state: MatchState = newDemoMatch(random);
  const balls: Ball[] = [];
  while (!state.result && balls.length < count) {
    const delivery: Delivery = nextDelivery(state, random);
    const next = play(state, delivery);
    state = next.state;
    const { batter, extras } = delivery.runs;
    balls.push({
      type: "ball",
      seq: balls.length + 1,
      matchId: "demo",
      run: 1,
      ...next.placement,
      ...delivery,
      runs: { batter, extras, total: batter + extras },
      score: next.score,
      ts: "",
    });
  }
  return { state, balls };
}
