import {
  type Ball,
  type Delivery,
  describe as describeBall,
  type MatchState,
  newMatch,
  play,
  surname,
} from "@krikbuzz/shared";
import { expect, test } from "vitest";
import {
  announcementFor,
  chaseOf,
  codeOf,
  groupByOver,
  howOut,
  markerOf,
  projectedOf,
  strikeRate,
} from "./describe.ts";

const side = (letter: string) => ({
  name: `Team ${letter}`,
  players: Array.from({ length: 11 }, (_, i) => `${letter}${i + 1}`),
});

function bowl(
  state: MatchState,
  change: Partial<Delivery> = {},
): { state: MatchState; ball: Ball } {
  const innings = state.innings.at(-1);
  if (!innings?.striker || !innings.nonStriker) throw new Error("No play");
  const over = Math.floor(innings.legalBalls / 6);
  const delivery: Delivery = {
    striker: innings.striker,
    nonStriker: innings.nonStriker,
    bowler: innings.bowler ?? `${innings.bowlingTeam.at(-1)}${11 - (over % 5)}`,
    runs: { batter: 0, extras: 0 },
    extraType: null,
    wicket: null,
    ...change,
  };
  const next = play(state, delivery);
  const total = delivery.runs.batter + delivery.runs.extras;
  const ball: Ball = {
    ...delivery,
    ...next.placement,
    type: "ball",
    seq: 1,
    matchId: "demo",
    run: 1,
    runs: { ...delivery.runs, total },
    score: next.score,
    ts: "",
  };
  return { state: next.state, ball };
}
const start = () => newMatch(side("A"), side("B"));
const caught = { kind: "caught", playerOut: "A1", fielder: "B3" } as const;

test("describes each kind of ball from its data alone", () => {
  const say = (change: Partial<Delivery>) => describeBall(bowl(start(), change).ball);
  expect(say({})).toBe("No run");
  expect(say({ runs: { batter: 1, extras: 0 } })).toBe("1 run");
  expect(say({ runs: { batter: 4, extras: 0 } })).toBe("Four");
  expect(say({ runs: { batter: 0, extras: 5 }, extraType: "wide" })).toBe("Wide, 5 runs");
  expect(say({ runs: { batter: 6, extras: 1 }, extraType: "noball" })).toBe(
    "No-ball, and 6 off the bat",
  );
  expect(say({ runs: { batter: 0, extras: 2 }, extraType: "legbye" })).toBe("2 leg byes");
  expect(say({ wicket: caught })).toBe("Out! A1 caught by B3.");
  expect(
    say({
      runs: { batter: 1, extras: 0 },
      wicket: { kind: "runout", playerOut: "A2", fielder: "B5" },
    }),
  ).toBe("Out! A2 run out by B5. 1 run completed.");
});

test("markers say what happened without relying on colour", () => {
  const marker = (change: Partial<Delivery>) => markerOf(bowl(start(), change).ball);
  expect(marker({ wicket: caught })).toMatchObject({ text: "W", tone: "wicket" });
  expect(marker({ runs: { batter: 0, extras: 1 }, extraType: "wide" }).text).toBe("wd");
  expect(marker({ runs: { batter: 4, extras: 1 }, extraType: "noball" }).text).toBe("5nb");
  expect(marker({ runs: { batter: 6, extras: 0 } })).toMatchObject({ text: "6", tone: "six" });
});

test("screen readers hear big moments and overs, not every ball", () => {
  let { state, ball } = bowl(start());
  expect(announcementFor(ball, state)).toBeNull();
  ({ state, ball } = bowl(state, { runs: { batter: 6, extras: 0 } }));
  expect(announcementFor(ball, state)).toBe("Six, A1. Team A 6 for 0.");
  for (let i = 0; i < 4; i++) ({ state, ball } = bowl(state));
  expect(announcementFor(ball, state)).toBe("End of over 1, 6 runs. Team A 6 for 0.");
});

test("works out the chase and announces the result", () => {
  let state = start();
  let ball: Ball;
  expect(chaseOf(state.innings[0] as never)).toBeNull();
  ({ state, ball } = bowl(state, { runs: { batter: 4, extras: 0 } }));
  const all = () => {
    const innings = state.innings.at(-1);
    return { kind: "bowled", playerOut: innings?.striker ?? "", fielder: null } as const;
  };
  for (let i = 0; i < 10; i++) ({ state, ball } = bowl(state, { wicket: all() }));
  expect(announcementFor(ball, state)).toContain("End of the innings. Team A 4 for 10.");
  expect(chaseOf(state.innings[1] as never)).toEqual({ runs: 5, balls: 120, rate: 0.25 });
  ({ state, ball } = bowl(state, { runs: { batter: 6, extras: 0 } }));
  expect(announcementFor(ball, state)).toBe("Six, B1. Team B won by 10 wickets. Team B 6 for 0.");
  expect(chaseOf(state.innings[1] as never)).toBeNull();
});

test("scorecard wording", () => {
  const { state } = bowl(start(), { wicket: caught });
  const [first, second] = state.innings[0]?.batters ?? [];
  expect(first && howOut(first)).toBe("c B3 b B11");
  expect(second && howOut(second)).toBe("not out");
  expect(strikeRate(15, 8)).toBe("187.5");
  expect(strikeRate(0, 0)).toBe("–");
  expect(surname("Aarav Kulmi")).toBe("Kulmi");
  expect(codeOf("Chennai Comets")).toBe("CHE");
});

test("groups balls by over, newest first", () => {
  let state = start();
  const balls: Ball[] = [];
  for (let i = 0; i < 8; i++) {
    const next = bowl(state);
    state = next.state;
    balls.push({ ...next.ball, seq: i + 1 });
  }
  const groups = groupByOver(balls);
  expect(groups.map((group) => group.over)).toEqual([2, 1]);
  expect(groups.map((group) => group.finished)).toEqual([false, true]);
  expect(groups[0]?.balls.map((ball) => ball.seq)).toEqual([8, 7]);
});

test("projects a first-innings total from the run rate, but never for a chase", () => {
  let state = start();
  expect(projectedOf(state.innings[0] as never)).toBeNull();
  ({ state } = bowl(state, { runs: { batter: 4, extras: 0 } }));
  ({ state } = bowl(state));
  expect(projectedOf(state.innings[0] as never)).toBe(240); // 4 from 2 balls, over 120 balls.
  expect(projectedOf({ ...state.innings[0], target: 100 } as never)).toBeNull();
});
