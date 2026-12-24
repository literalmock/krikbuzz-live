import { type Ball, ballLabel, currentInnings, plural, surname } from "@krikbuzz/shared";
import { answerTo, type MatchData, markOf } from "./queries.ts";

/** One over: who bowled, who faced each ball, and what each batter made in it. */
function overLines({ state, balls }: MatchData): string[] {
  return state.innings.flatMap((innings) =>
    innings.overs.map(({ over, bowler, runs, wickets }) => {
      const mine = balls.filter((b) => b.innings === innings.number && b.over === over);
      const faced = Map.groupBy(mine, (ball) => ball.striker);
      const batters = [...faced].map(([name, theirs]) => {
        const made = theirs.reduce((sum, b) => sum + b.runs.batter, 0);
        const count = theirs.filter((b) => b.extraType !== "wide").length;
        return `${name} ${plural(made, "run")} from ${plural(count, "ball")}`;
      });
      const each = mine.map((b) => `${ballLabel(b)} ${surname(b.striker)} ${markOf(b)}`);
      const { score } = mine.at(-1) as Ball;
      return `Over ${over} of the ${innings.battingTeam} innings, bowled by ${bowler}: ${plural(runs, "run")}, ${plural(wickets, "wicket")}. Batters in this over: ${batters.join(", ")}. Each ball: ${each.join("; ")}. Score after it: ${score.runs}/${score.wickets}.`;
    }),
  );
}

/**
 * Everything known about the match, as short true sentences worked out by code. The AI answers from
 * these, and names the ones it used.
 */
export function factsOf(data: MatchData): string[] {
  const { state, balls } = data;
  const [first, second] = state.teams;
  const now = currentInnings(state);
  const only = (query: "run_rate" | "top_scorer" | "top_bowler" | "best_over" | "last_wicket") =>
    state.innings
      .filter((i) => i.overs.length > 0)
      .map(
        (i) =>
          `In innings ${i.number} (${i.battingTeam}): ${answerTo({ query, innings: i.number === 1 ? 1 : 2 }, data)}`,
      );
  const wickets = balls.flatMap((ball) =>
    ball.wicket
      ? `Wicket ${ball.score.wickets} of the ${ball.battingTeam} innings: ${ball.wicket.playerOut} at ${ball.score.runs}/${ball.score.wickets}, ball ${ballLabel(ball)}, in over ${ball.over}.`
      : [],
  );
  const waiting = state.innings
    .filter((i) => !i.complete)
    .map((i) => {
      const team = state.teams.find(({ name }) => name === i.battingTeam);
      const left = team?.players.filter((name) => !i.batters.some((b) => b.name === name)) ?? [];
      return `Still to bat for ${i.battingTeam}: ${left.join(", ") || "nobody"}.`;
    });
  return [
    `${first.name} batted first and ${second.name} bat second. It is a T20 match with 20 overs for each side.`,
    `Innings ${now.number} is ${state.result ? "the last one" : "being played now"}, with ${now.battingTeam} batting and ${now.bowlingTeam} bowling.`,
    ...state.teams.map(({ name, players }) => `${name} players: ${players.join(", ")}.`),
    answerTo({ query: "score" }, data),
    answerTo({ query: "result" }, data),
    answerTo({ query: "chase" }, data),
    answerTo({ query: "at_crease" }, data),
    answerTo({ query: "partnership" }, data),
    answerTo({ query: "last_ball" }, data),
    `In the whole match: ${answerTo({ query: "top_scorer" }, data)}`,
    `In the whole match: ${answerTo({ query: "top_bowler" }, data)}`,
    `In the whole match: ${answerTo({ query: "best_over" }, data)}`,
    `In the whole match: ${answerTo({ query: "last_wicket" }, data)}`,
    ...(["run_rate", "top_scorer", "top_bowler", "best_over"] as const).flatMap(only),
    answerTo({ query: "extras" }, data),
    answerTo({ query: "boundaries" }, data),
    ...waiting,
    ...state.innings.flatMap((i) => [
      ...i.batters.map(
        ({ name }) =>
          `${i.battingTeam} batting: ${answerTo({ query: "batter", player: name }, data)}`,
      ),
      ...i.bowlers.map(
        ({ name }) =>
          `${i.bowlingTeam} bowling: ${answerTo({ query: "bowler", player: name }, data)}`,
      ),
    ]),
    ...wickets,
    ...overLines(data),
  ];
}
