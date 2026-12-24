import type {
  Ball,
  BatterCard,
  BowlerCard,
  Delivery,
  ExtraType,
  Innings,
  MatchResult,
  MatchState,
  OverTotal,
  Placement,
  Score,
  Team,
} from "./match.ts";

export const OVERS_PER_INNINGS = 20;
export const MAX_OVERS_PER_BOWLER = 4;
const BALLS_PER_OVER = 6;
export const ALL_OUT = 10;

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over to two decimals, or 0 before the first legal ball. */
export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return Math.round((runs * BALLS_PER_OVER * 100) / legalBalls) / 100;
}

export function scoreOf(innings: Innings): Score {
  return {
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
    runRate: runRate(innings.runs, innings.legalBalls),
    target: innings.target,
  };
}

/** The innings being played, or the last one if the match is over. */
export function currentInnings(state: MatchState): Innings {
  const innings = state.innings.at(-1);
  if (!innings) throw new Error("Match has no innings");
  return innings;
}

export function newMatch(battingFirst: Team, battingSecond: Team): MatchState {
  return {
    teams: [battingFirst, battingSecond],
    innings: [newInnings(1, battingFirst, battingSecond, null)],
    result: null,
  };
}

function newInnings(number: number, batting: Team, bowling: Team, target: number | null): Innings {
  const [first, second] = batting.players;
  if (!first || !second || batting.players.length !== 11) {
    throw new Error(`${batting.name} must have 11 players`);
  }
  return {
    number,
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    target,
    batters: [newBatter(first), newBatter(second)],
    bowlers: [],
    overs: [],
    striker: first,
    nonStriker: second,
    bowler: null,
    complete: false,
  };
}

function newBatter(name: string): BatterCard {
  return { name, runs: 0, balls: 0, fours: 0, sixes: 0, dismissal: null };
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid delivery: ${message}`);
}

const isRunCount = (n: number) => Number.isInteger(n) && n >= 0;

function validate(state: MatchState, innings: Innings, delivery: Delivery): void {
  const { striker, nonStriker, bowler, runs, extraType, wicket } = delivery;
  check(state.result === null, "the match is over");
  check(striker === innings.striker, `${striker} is not on strike`);
  check(nonStriker === innings.nonStriker, `${nonStriker} is not at the non-striker's end`);

  const fielding = state.teams.find((team) => team.name === innings.bowlingTeam);
  check(fielding?.players.includes(bowler) === true, `${bowler} is not in the fielding side`);
  if (innings.bowler !== null) {
    check(bowler === innings.bowler, "the bowler changed during an over");
  } else {
    check(bowler !== innings.overs.at(-1)?.bowler, `${bowler} bowled the previous over`);
    const card = innings.bowlers.find((b) => b.name === bowler);
    const spent = (card?.legalBalls ?? 0) >= MAX_OVERS_PER_BOWLER * BALLS_PER_OVER;
    check(!spent, `${bowler} has no overs left`);
  }

  check(isRunCount(runs.batter) && isRunCount(runs.extras), "runs must be whole numbers");
  if (extraType === null) check(runs.extras === 0, "extras need a type");
  else if (extraType === "noball") check(runs.extras === 1, "a no-ball adds one extra");
  else check(runs.extras >= 1 && runs.batter === 0, `a ${extraType} scores extras only`);

  if (wicket) {
    const { kind, playerOut } = wicket;
    check(playerOut === striker || playerOut === nonStriker, `${playerOut} is not batting`);
    if (kind !== "runout") {
      check(playerOut === striker, `only the striker can be out ${kind}`);
      check(runs.batter === 0, `no runs can be scored when out ${kind}`);
      check(
        extraType === null || (extraType === "wide" && kind === "stumped"),
        `a batter cannot be out ${kind} off a ${extraType}`,
      );
    }
  }
}

/** Runs the batters physically ran, which decides who faces next. */
function runsRun({ runs, extraType }: Delivery): number {
  if (extraType === "wide") return runs.extras - 1;
  if (extraType === "bye" || extraType === "legbye") return runs.extras;
  return runs.batter;
}

/**
 * Plays one delivery. Pure: the given state is not changed.
 * This is the only place where cricket's scoring rules live.
 */
export function play(
  state: MatchState,
  delivery: Delivery,
): { state: MatchState; placement: Placement; score: Score } {
  const before = currentInnings(state);
  validate(state, before, delivery);

  const { runs, extraType, wicket, bowler } = delivery;
  const total = runs.batter + runs.extras;
  const legal = extraType !== "wide" && extraType !== "noball";
  const conceded = extraType === "bye" || extraType === "legbye" ? 0 : total;
  const creditedToBowler = wicket !== null && wicket.kind !== "runout";
  const legalBalls = before.legalBalls + (legal ? 1 : 0);
  const overEnds = legal && legalBalls % BALLS_PER_OVER === 0;
  const placement: Placement = {
    innings: before.number,
    over: Math.floor(before.legalBalls / BALLS_PER_OVER) + 1,
    ballInOver: (before.legalBalls % BALLS_PER_OVER) + 1,
    legal,
    battingTeam: before.battingTeam,
  };

  const batters = before.batters.map((card): BatterCard => {
    let next = card;
    if (card.name === delivery.striker) {
      next = {
        ...next,
        runs: next.runs + runs.batter,
        balls: next.balls + (extraType === "wide" ? 0 : 1),
        fours: next.fours + (runs.batter === 4 ? 1 : 0),
        sixes: next.sixes + (runs.batter === 6 ? 1 : 0),
      };
    }
    if (card.name === wicket?.playerOut) next = { ...next, dismissal: { ...wicket, bowler } };
    return next;
  });

  const last = before.overs.at(-1);
  const over: OverTotal =
    last?.over === placement.over
      ? last
      : { over: placement.over, bowler, runs: 0, wickets: 0, conceded: 0 };
  const nextOver: OverTotal = {
    ...over,
    runs: over.runs + total,
    wickets: over.wickets + (wicket ? 1 : 0),
    conceded: over.conceded + conceded,
  };
  const overs =
    last === over ? [...before.overs.slice(0, -1), nextOver] : [...before.overs, nextOver];

  const newCard: BowlerCard = { name: bowler, legalBalls: 0, runs: 0, wickets: 0, maidens: 0 };
  const known = before.bowlers.some((card) => card.name === bowler);
  const bowlers = (known ? before.bowlers : [...before.bowlers, newCard]).map((card) =>
    card.name === bowler
      ? {
          ...card,
          legalBalls: card.legalBalls + (legal ? 1 : 0),
          runs: card.runs + conceded,
          wickets: card.wickets + (creditedToBowler ? 1 : 0),
          maidens: card.maidens + (overEnds && nextOver.conceded === 0 ? 1 : 0),
        }
      : card,
  );

  const wickets = before.wickets + (wicket ? 1 : 0);
  const teamRuns = before.runs + total;

  let ends: [string | null, string | null] = [before.striker, before.nonStriker];
  if (runsRun(delivery) % 2 === 1) ends.reverse();
  if (wicket) {
    // The next in the order takes the place of whoever is out.
    const batting = state.teams.find((team) => team.name === before.battingTeam);
    const incoming = wickets < ALL_OUT ? (batting?.players[batters.length] ?? null) : null;
    if (incoming) batters.push(newBatter(incoming));
    ends = ends.map((name) => (name === wicket.playerOut ? incoming : name)) as typeof ends;
  }
  if (overEnds) ends.reverse();

  const complete =
    wickets === ALL_OUT ||
    legalBalls === OVERS_PER_INNINGS * BALLS_PER_OVER ||
    (before.target !== null && teamRuns >= before.target);

  const after: Innings = {
    ...before,
    runs: teamRuns,
    wickets,
    legalBalls,
    extras: extraType
      ? { ...before.extras, [extraType]: before.extras[extraType as ExtraType] + runs.extras }
      : before.extras,
    batters,
    bowlers,
    overs,
    striker: ends[0],
    nonStriker: ends[1],
    bowler: overEnds ? null : bowler,
    complete,
  };

  const innings = [...state.innings.slice(0, -1), after];
  let result: MatchResult | null = null;
  if (complete && after.number === 1) {
    // Opens straight away, so its first over can be predicted before it starts.
    innings.push(newInnings(2, state.teams[1], state.teams[0], after.runs + 1));
  } else if (complete) {
    result = resultOf(after);
  }
  return { state: { ...state, innings, result }, placement, score: scoreOf(after) };
}

function resultOf(chase: Innings): MatchResult {
  const target = chase.target ?? 0;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (chase.runs >= target) {
    const margin = plural(ALL_OUT - chase.wickets, "wicket");
    return { winner: chase.battingTeam, text: `${chase.battingTeam} won by ${margin}` };
  }
  if (chase.runs === target - 1) return { winner: null, text: "Match tied" };
  const margin = plural(target - 1 - chase.runs, "run");
  return { winner: chase.bowlingTeam, text: `${chase.bowlingTeam} won by ${margin}` };
}

/** Applies a stored ball. Clients use this to follow the match from a snapshot. */
export function applyBall(state: MatchState, ball: Ball): MatchState {
  return play(state, ball).state;
}
