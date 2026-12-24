import { expect, test } from "vitest";
import { BUCKETS } from "./buckets.ts";
import type { Delivery, MatchState } from "./match.ts";
import { nextOver, overStatus, pointsFor } from "./predictions.ts";
import { currentInnings, newMatch, play } from "./scoring.ts";

const side = (letter: string) => ({
  name: `Team ${letter}`,
  players: Array.from({ length: 11 }, (_, i) => `${letter}${i + 1}`),
});
const start = () => newMatch(side("A"), side("B"));

/** Bowls the same kind of ball `count` times, or until the match ends. */
function bowl(state: MatchState, count: number, runs = 0, change: Partial<Delivery> = {}) {
  for (let i = 0; i < count && !state.result; i++) {
    const innings = currentInnings(state);
    const over = Math.floor(innings.legalBalls / 6);
    state = play(state, {
      striker: innings.striker ?? "",
      nonStriker: innings.nonStriker ?? "",
      bowler: innings.bowler ?? `${innings.bowlingTeam.at(-1)}${11 - (over % 5)}`,
      runs: { batter: runs, extras: 0 },
      extraType: null,
      wicket: null,
      ...change,
    }).state;
  }
  return state;
}
const wickets = (state: MatchState, count: number) => {
  for (let i = 0; i < count; i++) {
    const playerOut = currentInnings(state).striker ?? "";
    state = bowl(state, 1, 0, { wicket: { kind: "bowled", playerOut, fielder: null } });
  }
  return state;
};
const WIDE = { runs: { batter: 0, extras: 1 }, extraType: "wide" } as const;

test("scores every pair of buckets", () => {
  const runs = { "0-5": 5, "6-10": 6, "11+": 11 };
  const table = BUCKETS.map((bucket) => BUCKETS.map((actual) => pointsFor(bucket, runs[actual])));
  expect(table).toEqual([
    [10, 3, 0],
    [3, 10, 3],
    [0, 3, 10],
  ]);
});

test("an over locks with its first delivery, even a wide, and ends with its sixth legal one", () => {
  let state = start();
  expect(overStatus(state, 1, 1)).toEqual({ is: "upcoming" });
  state = bowl(state, 1, 0, WIDE);
  expect(overStatus(state, 1, 1)).toEqual({ is: "playing", runs: 1 });
  state = bowl(state, 5, 1);
  expect(overStatus(state, 1, 1).is).toBe("playing");
  state = bowl(state, 1, 4);
  expect(overStatus(state, 1, 1)).toEqual({ is: "finished", runs: 10 });
  expect(overStatus(state, 1, 2)).toEqual({ is: "upcoming" });
  expect(overStatus(state, 2, 1)).toEqual({ is: "upcoming" });
});

test("when an innings ends early, a part over counts and later overs were never bowled", () => {
  const state = wickets(bowl(start(), 7, 2), 10); // All out after 17 balls.
  expect(overStatus(state, 1, 3)).toEqual({ is: "finished", runs: 0 });
  expect(overStatus(state, 1, 4)).toEqual({ is: "never bowled" });
  expect(overStatus(state, 2, 1)).toEqual({ is: "upcoming" });
  const won = bowl(state, 4, 4); // 15 to win: four fours.
  expect(won.result?.winner).toBe("Team B");
  expect(overStatus(won, 2, 1)).toEqual({ is: "finished", runs: 16 });
  expect(overStatus(won, 2, 2)).toEqual({ is: "never bowled" });
});

test("offers the next over while the current one is being bowled", () => {
  const at = (state: MatchState) => nextOver(state, 7);
  expect(at(start())).toEqual({ run: 7, innings: 1, over: 1 });
  expect(at(bowl(start(), 1))).toEqual({ run: 7, innings: 1, over: 2 });
  expect(at(bowl(start(), 6))).toEqual({ run: 7, innings: 1, over: 2 });
  expect(at(bowl(bowl(start(), 6), 1, 0, WIDE))).toEqual({ run: 7, innings: 1, over: 3 });
  expect(at(bowl(start(), 113))).toEqual({ run: 7, innings: 1, over: 20 });
});

test("near the end of an innings, offers the first over of what comes next", () => {
  const at = (state: MatchState) => nextOver(state, 7);
  const secondInnings = { run: 7, innings: 2, over: 1 };
  const nextMatch = { run: 8, innings: 1, over: 1 };
  expect(at(bowl(start(), 115))).toEqual(secondInnings); // The last over is on.
  expect(at(wickets(start(), 9))).toEqual(secondInnings);
  const chase = bowl(start(), 120, 1); // 121 to win.
  expect(at(chase)).toEqual(secondInnings);
  expect(at(bowl(chase, 28, 4))).toEqual({ run: 7, innings: 2, over: 6 });
  expect(at(bowl(chase, 29, 4))).toEqual(nextMatch); // One hit away.
  expect(at(bowl(chase, 31, 4))).toEqual(nextMatch); // Won.
  expect(at(bowl(chase, 115))).toEqual(nextMatch);
});
