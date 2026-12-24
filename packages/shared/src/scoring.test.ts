import { describe, expect, test } from "vitest";
import type { Delivery, MatchState } from "./match.ts";
import { currentInnings, formatOvers, newMatch, play, runRate, scoreOf } from "./scoring.ts";

const side = (letter: string) => ({
  name: `Team ${letter}`,
  players: Array.from({ length: 11 }, (_, i) => `${letter}${i + 1}`),
});
const start = () => newMatch(side("A"), side("B"));

type Partial_ = Partial<Omit<Delivery, "runs">> & { bat?: number; extras?: number };

/** Bowls with whoever is due on strike, alternating two sets of bowlers. */
function bowl(state: MatchState, { bat = 0, extras = 0, ...rest }: Partial_ = {}): MatchState {
  const innings = currentInnings(state);
  const letter = innings.bowlingTeam.at(-1);
  const over = Math.floor(innings.legalBalls / 6);
  return play(state, {
    striker: innings.striker ?? "",
    nonStriker: innings.nonStriker ?? "",
    bowler: innings.bowler ?? `${letter}${11 - (over % 5)}`,
    extraType: null,
    wicket: null,
    ...rest,
    runs: { batter: bat, extras },
  }).state;
}
const times = (n: number, state: MatchState, ball?: Partial_) => {
  let next = state;
  for (let i = 0; i < n; i++) next = bowl(next, ball);
  return next;
};
const out = (state: MatchState) =>
  bowl(state, {
    wicket: { kind: "bowled", playerOut: currentInnings(state).striker ?? "", fielder: null },
  });

test("overs and run rate use legal balls", () => {
  expect(formatOvers(39)).toBe("6.3");
  expect(formatOvers(120)).toBe("20.0");
  expect(runRate(58, 39)).toBe(8.92);
  expect(runRate(5, 0)).toBe(0);
});

describe("extras", () => {
  test("a wide adds runs but is not a legal ball or a ball faced", () => {
    const innings = currentInnings(bowl(start(), { extraType: "wide", extras: 1 }));
    expect(scoreOf(innings)).toMatchObject({ runs: 1, overs: "0.0", runRate: 0 });
    expect(innings.batters[0]).toMatchObject({ runs: 0, balls: 0 });
    expect(innings.bowlers[0]).toMatchObject({ runs: 1, legalBalls: 0 });
    expect(innings.striker).toBe("A1");
  });

  test("a no-ball is faced, and the batter keeps runs off the bat", () => {
    const innings = currentInnings(bowl(start(), { extraType: "noball", extras: 1, bat: 4 }));
    expect(scoreOf(innings)).toMatchObject({ runs: 5, overs: "0.0" });
    expect(innings.batters[0]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(innings.bowlers[0]?.runs).toBe(5);
  });

  test.each(["bye", "legbye"] as const)("a %s is charged to neither batter nor bowler", (type) => {
    const innings = currentInnings(bowl(start(), { extraType: type, extras: 1 }));
    expect(scoreOf(innings)).toMatchObject({ runs: 1, overs: "0.1" });
    expect(innings.batters[0]).toMatchObject({ runs: 0, balls: 1 });
    expect(innings.bowlers[0]?.runs).toBe(0);
    expect(innings.striker).toBe("A2");
  });

  test("runs taken on a wide change the strike", () => {
    const innings = currentInnings(bowl(start(), { extraType: "wide", extras: 2 }));
    expect(innings.striker).toBe("A2");
  });
});

describe("strike", () => {
  test("changes on odd runs and at the end of an over", () => {
    expect(currentInnings(bowl(start(), { bat: 1 })).striker).toBe("A2");
    expect(currentInnings(bowl(start(), { bat: 2 })).striker).toBe("A1");
    expect(currentInnings(times(6, start())).striker).toBe("A2");
    expect(currentInnings(bowl(times(5, start()), { bat: 1 })).striker).toBe("A1");
  });

  test("a new batter replaces the one who is out", () => {
    expect(currentInnings(out(start()))).toMatchObject({ striker: "A3", nonStriker: "A2" });
    const runOut = bowl(start(), {
      bat: 1,
      wicket: { kind: "runout", playerOut: "A2", fielder: "B4" },
    });
    // A1 and A2 crossed for one, then A2 was out at the striker's end.
    expect(currentInnings(runOut)).toMatchObject({ striker: "A3", nonStriker: "A1", runs: 1 });
    expect(currentInnings(runOut).bowlers[0]?.wickets).toBe(0);
  });
});

test("a maiden needs no runs charged to the bowler, but byes are allowed", () => {
  const withBye = bowl(times(5, start()), { extraType: "bye", extras: 4 });
  expect(currentInnings(withBye).bowlers[0]?.maidens).toBe(1);
  const withWide = times(5, bowl(times(1, start()), { extraType: "wide", extras: 1 }));
  expect(currentInnings(withWide).bowlers[0]?.maidens).toBe(0);
});

describe("innings and results", () => {
  const allOut = (state: MatchState) => {
    let next = state;
    for (let i = 0; i < 10; i++) next = out(next);
    return next;
  };

  test("ends after 20 overs and sets a target", () => {
    const state = times(120, start(), { bat: 1 });
    expect(state.innings[0]).toMatchObject({ complete: true, runs: 120, legalBalls: 120 });
    expect(currentInnings(state)).toMatchObject({ number: 2, target: 121, battingTeam: "Team B" });
  });

  test("ends at ten wickets with one batter left", () => {
    const state = allOut(start());
    expect(state.innings[0]).toMatchObject({ complete: true, wickets: 10 });
    expect(state.innings[0]?.batters).toHaveLength(11);
    expect(state.innings[0]?.batters.filter((b) => !b.dismissal)).toHaveLength(1);
  });

  test("a chase ends as soon as the target is passed, even on a wide", () => {
    const chase = bowl(allOut(start()), { extraType: "wide", extras: 1 });
    expect(chase.result).toEqual({ winner: "Team B", text: "Team B won by 10 wickets" });
    expect(() => bowl(chase)).toThrow(/match is over/);
  });

  test("defended totals and ties", () => {
    const set = allOut(bowl(start(), { bat: 2 }));
    expect(allOut(set).result?.text).toBe("Team A won by 2 runs");
    expect(allOut(bowl(set, { bat: 1 })).result?.text).toBe("Team A won by 1 run");
    expect(allOut(bowl(set, { bat: 2 })).result).toEqual({ winner: null, text: "Match tied" });
  });
});

test("rejects impossible deliveries and never changes its input", () => {
  const state = start();
  const copy = structuredClone(state);
  expect(() => bowl(state, { striker: "A2" })).toThrow(/not on strike/);
  expect(() => bowl(state, { bowler: "A1" })).toThrow(/fielding side/);
  expect(() => bowl(state, { extraType: "wide", extras: 1, bat: 1 })).toThrow(/extras only/);
  expect(() => bowl(state, { extras: 1 })).toThrow(/need a type/);
  expect(() =>
    bowl(state, {
      extraType: "noball",
      extras: 1,
      wicket: { kind: "bowled", playerOut: "A1", fielder: null },
    }),
  ).toThrow(/cannot be out bowled/);
  expect(() => bowl(times(6, state), { bowler: "B11" })).toThrow(/previous over/);
  expect(() => bowl(times(1, state), { bowler: "B2" })).toThrow(/during an over/);
  bowl(state, { bat: 4 });
  expect(state).toEqual(copy);
});
