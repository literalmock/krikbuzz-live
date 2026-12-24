import {
  type Ball,
  type BatterCard,
  type BowlerCard,
  ballLabel,
  currentInnings,
  describe,
  formatOvers,
  type Innings,
  type MatchResult,
  type MatchState,
  OVERS_PER_INNINGS,
  plural,
  runRate,
  surname,
} from "@krikbuzz/shared";
import { z } from "zod";

/** Everything an answer may be built from. */
export interface MatchData {
  state: MatchState;
  /** Every ball of this match, oldest first. */
  balls: Ball[];
  previousResult: MatchResult | null;
}

const innings = z.union([z.literal(1), z.literal(2)]).nullish();
const player = z.string().min(1).max(60);

/** The questions that can be answered. Without `innings`, an answer covers the whole match. */
export const querySchema = z.discriminatedUnion("query", [
  z.object({ query: z.literal("score"), innings }),
  z.object({ query: z.literal("result") }),
  z.object({ query: z.literal("chase") }),
  z.object({ query: z.literal("run_rate"), innings }),
  z.object({ query: z.literal("top_scorer"), innings }),
  z.object({ query: z.literal("top_bowler"), innings }),
  z.object({ query: z.literal("batter"), player }),
  z.object({ query: z.literal("bowler"), player }),
  z.object({ query: z.literal("at_crease") }),
  z.object({ query: z.literal("over"), over: z.int(), innings }),
  z.object({ query: z.literal("best_over"), innings }),
  z.object({ query: z.literal("last_wicket"), innings }),
  z.object({ query: z.literal("last_ball") }),
  z.object({ query: z.literal("extras"), innings }),
  z.object({ query: z.literal("boundaries"), innings }),
  z.object({ query: z.literal("partnership") }),
]);
export type Query = z.infer<typeof querySchema>;

/** "20" or "11.1", because nobody says "20.0 overs". */
const overs = (legalBalls: number) => formatOvers(legalBalls).replace(/\.0$/, "");
const andList = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");
const figures = (b: BowlerCard) =>
  `${plural(b.wickets, "wicket")} for ${plural(b.runs, "run")} in ${overs(b.legalBalls)} overs`;
const knock = (b: BatterCard) => `${plural(b.runs, "run")} from ${plural(b.balls, "ball")}`;
const total = (i: Innings) => `${i.runs}/${i.wickets}`;
const started = (i: Innings) => i.overs.length > 0;
const NOTHING_YET = "Nothing has been bowled there yet.";

function dismissalOf({ dismissal }: BatterCard): string {
  if (!dismissal) return "not out";
  const { kind, bowler, fielder } = dismissal;
  switch (kind) {
    case "caught":
      return `caught by ${fielder} off ${bowler}`;
    case "stumped":
      return `stumped by ${fielder} off ${bowler}`;
    case "lbw":
      return `lbw to ${bowler}`;
    case "bowled":
      return `bowled by ${bowler}`;
    case "runout":
      return `run out by ${fielder}`;
  }
}

/** Finds a player by full name, surname or first name. */
export function findPlayer(state: MatchState, name: string): string | null {
  const wanted = name.trim().toLowerCase();
  const everyone = state.teams.flatMap((team) => team.players);
  const matches = everyone.filter(
    (full) => full.toLowerCase() === wanted || full.toLowerCase().split(" ").includes(wanted),
  );
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

/**
 * Answers one question from the stored match alone. The AI has no part in this, so every name and
 * number here comes from the data.
 */
export function answerTo(query: Query, { state, balls, previousResult }: MatchData): string {
  const now = currentInnings(state);
  const wanted = "innings" in query ? query.innings : null;
  const chosen = state.innings.filter((i) => started(i) && (!wanted || i.number === wanted));
  const inChosen = (ball: Ball) => chosen.some((i) => i.number === ball.innings);

  switch (query.query) {
    case "score": {
      if (chosen.length === 0) return NOTHING_YET;
      const lines = chosen.map((i) =>
        i.complete
          ? `${i.battingTeam} made ${total(i)} in ${overs(i.legalBalls)} overs.`
          : `${i.battingTeam} are ${total(i)} after ${overs(i.legalBalls)} overs.`,
      );
      if (state.result) lines.push(`${state.result.text}.`);
      return lines.join(" ");
    }

    case "result": {
      if (state.result) return `${state.result.text}.`;
      const last = previousResult ? ` In the previous match, ${previousResult.text}.` : "";
      return `This match is still being played.${last}`;
    }

    case "chase": {
      if (state.result) return `The chase is over. ${state.result.text}.`;
      if (now.target === null) {
        return `No target yet. ${now.battingTeam} are still batting in the first innings.`;
      }
      const runs = now.target - now.runs;
      const left = OVERS_PER_INNINGS * 6 - now.legalBalls;
      return `${now.battingTeam} need ${plural(runs, "run")} from ${plural(left, "ball")} to reach the target of ${now.target}. The required rate is ${runRate(runs, left).toFixed(2)} an over.`;
    }

    case "run_rate": {
      const i = wanted ? chosen[0] : (chosen.at(-1) ?? now);
      if (!i || i.legalBalls === 0) return NOTHING_YET;
      return `${i.battingTeam} ${i.complete ? "scored" : "are scoring"} at ${runRate(i.runs, i.legalBalls).toFixed(2)} runs an over, with ${total(i)} from ${overs(i.legalBalls)} overs.`;
    }

    case "top_scorer": {
      const batters = chosen.flatMap((i) => i.batters);
      const most = Math.max(0, ...batters.map((b) => b.runs));
      if (most === 0) return "Nobody has scored a run off the bat yet.";
      const top = batters.filter((b) => b.runs === most);
      if (top.length > 1) {
        return `${andList(top.map((b) => b.name))} are level as top scorers with ${plural(most, "run")} each.`;
      }
      const [b] = top as [BatterCard];
      return `${b.name} is the top scorer with ${knock(b)}, ${b.dismissal ? "and is out" : "not out"}.`;
    }

    case "top_bowler": {
      const bowlers = chosen.flatMap((i) => i.bowlers).filter((b) => b.wickets > 0);
      const [first] = bowlers.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
      if (!first) return "No bowler has taken a wicket yet.";
      const level = bowlers.filter((b) => b.wickets === first.wickets && b.runs === first.runs);
      if (level.length > 1) {
        return `${andList(level.map((b) => b.name))} are level as best bowlers with ${plural(first.wickets, "wicket")} for ${plural(first.runs, "run")} each.`;
      }
      return `${first.name} is the best bowler with ${figures(first)}.`;
    }

    case "batter":
    case "bowler": {
      const name = findPlayer(state, query.player);
      if (!name) return "That player is not in this match.";
      const team = state.teams.find(({ players }) => players.includes(name))?.name;
      const batting = state.innings.flatMap((i) => i.batters).find((b) => b.name === name);
      const bowling = state.innings.flatMap((i) => i.bowlers).find((b) => b.name === name);
      if (query.query === "bowler") {
        return bowling ? `${name} has ${figures(bowling)}.` : `${name} of ${team} has not bowled.`;
      }
      if (!batting) return `${name} of ${team} has not batted yet.`;
      const hits = `with ${plural(batting.fours, "four")} and ${batting.sixes === 1 ? "1 six" : `${batting.sixes} sixes`}`;
      return batting.dismissal
        ? `${name} made ${knock(batting)}, ${hits}, and was ${dismissalOf(batting)}.`
        : `${name} has ${knock(batting)}, ${hits}, and is not out.`;
    }

    case "at_crease": {
      if (state.result) return `The match is over. ${state.result.text}.`;
      const pair = [now.striker, now.nonStriker].flatMap(
        (name) => now.batters.find((b) => b.name === name) ?? [],
      );
      const bowler = now.bowlers.find((b) => b.name === now.bowler);
      const batting = `${andList(pair.map((b) => `${b.name} (${knock(b)})`))} are batting for ${now.battingTeam}.`;
      return bowler ? `${batting} ${bowler.name} is bowling, with ${figures(bowler)}.` : batting;
    }

    case "over": {
      if (query.over < 1 || query.over > OVERS_PER_INNINGS) {
        return `Each innings has overs 1 to ${OVERS_PER_INNINGS}.`;
      }
      const lines = chosen.flatMap((i) => {
        const over = i.overs.find((o) => o.over === query.over);
        if (!over) return [];
        const inOver = balls.filter((b) => b.innings === i.number && b.over === query.over);
        const each = inOver.map((ball) => markOf(ball)).join(", ");
        const batters = andList([...new Set(inOver.map((ball) => ball.striker))]);
        return `Over ${query.over} of the ${i.battingTeam} innings, bowled by ${over.bowler} to ${batters}: ${plural(over.runs, "run")} and ${plural(over.wickets, "wicket")} (${each}).`;
      });
      return lines.join(" ") || `Over ${query.over} has not been bowled.`;
    }

    case "best_over": {
      const all = chosen.flatMap((i) => i.overs.map((o) => ({ ...o, team: i.battingTeam })));
      const [best] = all.sort((a, b) => b.runs - a.runs);
      if (!best) return NOTHING_YET;
      return `The most expensive over is over ${best.over} of the ${best.team} innings, bowled by ${best.bowler}, with ${plural(best.runs, "run")}.`;
    }

    case "last_wicket": {
      const ball = balls.findLast((b) => b.wicket && inChosen(b));
      if (!ball?.wicket) return "No wicket has fallen yet.";
      const card = state.innings
        .flatMap((i) => i.batters)
        .find((b) => b.name === ball.wicket?.playerOut);
      if (!card) return NOTHING_YET;
      return `The last wicket was ${card.name}, ${dismissalOf(card)} for ${card.runs}, on ball ${ballLabel(ball)}. That made it ${ball.score.runs}/${ball.score.wickets}.`;
    }

    case "last_ball": {
      const ball = balls.at(-1);
      if (!ball) return NOTHING_YET;
      return `Ball ${ballLabel(ball)}, ${surname(ball.bowler)} to ${surname(ball.striker)}: ${describe(ball).replace(/\.$/, "")}. ${ball.battingTeam} are ${ball.score.runs}/${ball.score.wickets}.`;
    }

    case "extras": {
      if (chosen.length === 0) return NOTHING_YET;
      return chosen
        .map(({ battingTeam, extras }) => {
          const { wide, noball, bye, legbye } = extras;
          const sum = wide + noball + bye + legbye;
          return `The ${battingTeam} innings has ${plural(sum, "extra")}: ${plural(wide, "wide")}, ${plural(noball, "no-ball")}, ${plural(bye, "bye")} and ${plural(legbye, "leg bye")}.`;
        })
        .join(" ");
    }

    case "boundaries": {
      if (chosen.length === 0) return NOTHING_YET;
      return chosen
        .map(({ battingTeam, batters }) => {
          const fours = batters.reduce((sum, b) => sum + b.fours, 0);
          const sixes = batters.reduce((sum, b) => sum + b.sixes, 0);
          return `${battingTeam} have hit ${plural(fours, "four")} and ${sixes === 1 ? "1 six" : `${sixes} sixes`}.`;
        })
        .join(" ");
    }

    case "partnership": {
      if (state.result) return `The match is over. ${state.result.text}.`;
      const mine = balls.filter((b) => b.innings === now.number);
      const since = mine.slice(mine.findLastIndex((b) => b.wicket) + 1);
      const runs = since.reduce((sum, b) => sum + b.runs.total, 0);
      const legal = since.filter((b) => b.legal).length;
      return `${now.striker} and ${now.nonStriker} have added ${plural(runs, "run")} together from ${plural(legal, "ball")}.`;
    }
  }
}

/** A ball as scorers write it, such as "4", "W" or "2 wides". */
export function markOf({ runs, extraType, wicket }: Ball): string {
  if (wicket) return runs.total > 0 ? `W and ${runs.total}` : "W";
  switch (extraType) {
    case "wide":
      return plural(runs.total, "wide");
    case "noball":
      return runs.batter > 0 ? `no-ball and ${runs.batter}` : "no-ball";
    case "bye":
      return plural(runs.extras, "bye");
    case "legbye":
      return plural(runs.extras, "leg bye");
    default:
      return String(runs.batter);
  }
}
