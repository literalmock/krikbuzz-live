import {
  currentInnings,
  type Delivery,
  type Innings,
  MAX_OVERS_PER_BOWLER,
  type MatchState,
  newMatch,
  OVERS_PER_INNINGS,
  type WicketKind,
} from "@krikbuzz/shared";
import { AWAY, HOME, KEEPERS, skillOf } from "./teams.ts";

/** Returns a number from 0 up to, but not including, 1. */
export type Random = () => number;

export function newDemoMatch(random: Random): MatchState {
  return random() < 0.5 ? newMatch(HOME, AWAY) : newMatch(AWAY, HOME);
}

function pick<T>(random: Random, options: readonly (readonly [T, number])[]): T {
  let roll = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll < 0) return value;
  }
  const last = options.at(-1);
  if (!last) throw new Error("Nothing to pick from");
  return last[0];
}

function chooseBowler(innings: Innings, fielders: string[], random: Random): string {
  if (innings.bowler) return innings.bowler;
  const oversLeft = OVERS_PER_INNINGS - innings.overs.length;
  const previous = innings.overs.at(-1)?.bowler;
  const options = fielders
    .filter((name) => skillOf(name).bowl > 0)
    .map((name) => {
      const card = innings.bowlers.find((bowler) => bowler.name === name);
      return { name, left: MAX_OVERS_PER_BOWLER - Math.ceil((card?.legalBalls ?? 0) / 6) };
    })
    .filter(({ left }) => left > 0);
  const available = options.filter(({ name }) => name !== previous);
  // Nobody can bowl two overs in a row, so a bowler with many overs left must not be saved too long.
  const urgent = available.filter(({ left }) => left * 2 > oversLeft);
  return pick(
    random,
    (urgent.length > 0 ? urgent : available).map(
      ({ name, left }) => [name, left * skillOf(name).bowl] as const,
    ),
  );
}

type Outcome = "0" | "1" | "2" | "3" | "4" | "6" | "wicket" | "wide" | "noball" | "bye" | "legbye";

function chooseOutcome(innings: Innings, striker: string, bowler: string, random: Random): Outcome {
  const edge = skillOf(striker).bat - skillOf(bowler).bowl; // -1 to 1
  const over = innings.legalBalls / 6;
  let attack = over < 6 ? 1.1 : over < 15 ? 0.9 : 1.5;
  if (innings.target !== null) {
    const needed = ((innings.target - innings.runs) * 6) / (120 - innings.legalBalls);
    attack *= Math.min(1.5, Math.max(0.8, needed / 8.5));
  }
  return pick<Outcome>(random, [
    ["0", 34 * (1 - 0.3 * edge)],
    ["1", 38],
    ["2", 7],
    ["3", 0.5],
    ["4", 11.5 * attack * (1 + 0.5 * edge)],
    ["6", 5 * attack * (1 + 0.6 * edge)],
    ["wicket", 4.6 * Math.sqrt(attack) * (1 - 0.6 * edge)],
    ["wide", 3.5],
    ["noball", 0.6],
    ["bye", 0.5],
    ["legbye", 1.3],
  ]);
}

/** Invents the next delivery. The scoring engine decides what it means for the match. */
export function nextDelivery(state: MatchState, random: Random): Delivery {
  const innings = currentInnings(state);
  const { striker, nonStriker } = innings;
  const fielders = state.teams.find((team) => team.name === innings.bowlingTeam)?.players;
  if (!striker || !nonStriker || !fielders) throw new Error("No play is possible");
  const bowler = chooseBowler(innings, fielders, random);
  const base = { striker, nonStriker, bowler, wicket: null };
  const extra = (extraType: Delivery["extraType"], extras: number, batter = 0): Delivery => ({
    ...base,
    extraType,
    runs: { batter, extras },
  });

  const outcome = chooseOutcome(innings, striker, bowler, random);
  switch (outcome) {
    case "wide":
      return extra(
        "wide",
        pick(random, [
          [1, 90],
          [2, 6],
          [5, 4],
        ]),
      );
    case "noball":
      return extra(
        "noball",
        1,
        pick(random, [
          [0, 40],
          [1, 35],
          [4, 15],
          [6, 10],
        ]),
      );
    case "bye":
    case "legbye":
      return extra(
        outcome,
        pick(random, [
          [1, 85],
          [2, 7],
          [4, 8],
        ]),
      );
    case "wicket": {
      const kind = pick<WicketKind>(random, [
        ["caught", 62],
        ["bowled", 18],
        ["lbw", 10],
        ["runout", 6],
        ["stumped", 4],
      ]);
      const others = fielders.filter((name) => name !== bowler);
      let fielder: string | null = null;
      if (kind === "stumped") fielder = KEEPERS[innings.bowlingTeam] ?? null;
      else if (kind === "caught" || kind === "runout") {
        fielder = pick(
          random,
          others.map((name) => [name, 1] as const),
        );
      }
      const isRunOut = kind === "runout";
      return {
        ...base,
        extraType: null,
        runs: {
          batter: isRunOut
            ? pick(random, [
                [0, 60],
                [1, 40],
              ])
            : 0,
          extras: 0,
        },
        wicket: { kind, playerOut: isRunOut && random() < 0.5 ? nonStriker : striker, fielder },
      };
    }
    default:
      return { ...base, extraType: null, runs: { batter: Number(outcome), extras: 0 } };
  }
}
