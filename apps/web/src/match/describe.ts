import type { Ball, BatterCard, Innings, MatchState } from "@krikbuzz/shared";
import { currentInnings, OVERS_PER_INNINGS, runRate } from "@krikbuzz/shared";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The short code on scoreboards: "Chennai Comets" is "CHE". */
export const codeOf = (team: string) => team.slice(0, 3).toUpperCase();

/** "Aarav Kulmi" is "Kulmi". No two players share a surname. */
export const surname = (player: string) => player.slice(player.lastIndexOf(" ") + 1);

/** Cricket's name for a delivery, such as "6.3". */
export const ballLabel = (ball: Ball) => `${ball.over - 1}.${ball.ballInOver}`;

export type Tone = "wicket" | "six" | "four" | "extra" | "run" | "dot";

/** The marker for a ball: its text, colour, and words for a screen reader. */
export function markerOf(ball: Ball): { text: string; tone: Tone; words: string } {
  const { runs, extraType, wicket } = ball;
  const words = describe(ball);
  if (wicket) return { text: "W", tone: "wicket", words };
  if (extraType) {
    const short = { wide: "wd", noball: "nb", bye: "b", legbye: "lb" }[extraType];
    return { text: runs.total > 1 ? `${runs.total}${short}` : short, tone: "extra", words };
  }
  if (runs.batter === 6) return { text: "6", tone: "six", words };
  if (runs.batter === 4) return { text: "4", tone: "four", words };
  return { text: String(runs.batter), tone: runs.batter === 0 ? "dot" : "run", words };
}

const DISMISSAL = {
  bowled: "bowled",
  caught: "caught",
  lbw: "lbw",
  stumped: "stumped",
  runout: "run out",
};

/** What happened, in plain words. States only what the ball's data says. */
export function describe(ball: Ball): string {
  const { runs, extraType, wicket } = ball;
  if (wicket) {
    const how = DISMISSAL[wicket.kind];
    const by = wicket.fielder ? ` by ${wicket.fielder}` : "";
    const scored = runs.total > 0 ? ` ${plural(runs.total, "run")} completed.` : "";
    return `Out! ${wicket.playerOut} ${how}${by}.${scored}`;
  }
  switch (extraType) {
    case "wide":
      return runs.total === 1 ? "Wide" : `Wide, ${runs.total} runs`;
    case "noball":
      return runs.batter > 0 ? `No-ball, and ${runs.batter} off the bat` : "No-ball";
    case "bye":
      return plural(runs.extras, "bye");
    case "legbye":
      return plural(runs.extras, "leg bye");
  }
  if (runs.batter === 6) return "Six";
  if (runs.batter === 4) return "Four";
  return runs.batter === 0 ? "No run" : plural(runs.batter, "run");
}

export function howOut({ dismissal }: BatterCard): string {
  if (!dismissal) return "not out";
  const { kind, bowler, fielder } = dismissal;
  switch (kind) {
    case "caught":
      return `c ${fielder} b ${bowler}`;
    case "stumped":
      return `st ${fielder} b ${bowler}`;
    case "lbw":
      return `lbw b ${bowler}`;
    case "bowled":
      return `b ${bowler}`;
    case "runout":
      return `run out (${fielder})`;
  }
}

/** Runs per 100 balls, or a dash before the first ball. */
export const strikeRate = (runs: number, balls: number) =>
  balls === 0 ? "–" : ((runs * 100) / balls).toFixed(1);

/** What the side batting second still has to do, or null when nothing is left to chase. */
export function chaseOf(innings: Innings): { runs: number; balls: number; rate: number } | null {
  if (innings.target === null || innings.complete) return null;
  const runs = innings.target - innings.runs;
  const balls = OVERS_PER_INNINGS * 6 - innings.legalBalls;
  return { runs, balls, rate: runRate(runs, balls) };
}

/** The first-innings total if the run rate so far holds, or null when there is nothing to project. */
export function projectedOf({ target, complete, runs, legalBalls }: Innings): number | null {
  if (target !== null || complete || legalBalls === 0) return null;
  return Math.round((runs * OVERS_PER_INNINGS * 6) / legalBalls);
}

/**
 * Words for a screen reader after a live ball, or null to stay quiet. Reading out every ball would
 * be tiring, so only wickets, boundaries, finished overs and results are spoken.
 */
export function announcementFor(ball: Ball, state: MatchState): string | null {
  const parts: string[] = [];
  if (ball.wicket || ball.runs.batter === 4 || ball.runs.batter === 6) {
    parts.push(ball.wicket ? describe(ball) : `${describe(ball)}, ${ball.striker}.`);
  }
  if (ball.legal && ball.ballInOver === 6) {
    const innings = state.innings.find((i) => i.number === ball.innings);
    const over = innings?.overs.find((o) => o.over === ball.over);
    if (over) parts.push(`End of over ${ball.over}, ${plural(over.runs, "run")}.`);
  }
  if (state.result) parts.push(`${state.result.text}.`);
  else if (currentInnings(state).number !== ball.innings) parts.push("End of the innings.");
  if (parts.length === 0) return null;
  parts.push(`${ball.battingTeam} ${ball.score.runs} for ${ball.score.wickets}.`);
  return parts.join(" ");
}

export interface OverGroup {
  key: string;
  innings: number;
  over: number;
  battingTeam: string;
  /** No more balls will be added to it. */
  finished: boolean;
  /** Newest first. */
  balls: Ball[];
}

/** Groups balls by over, newest first, ready for the feed. */
export function groupByOver(balls: Ball[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (const ball of balls.toReversed()) {
    const key = `${ball.innings}-${ball.over}`;
    const current = groups.at(-1);
    if (current?.key === key) current.balls.push(ball);
    else {
      const { innings, over, battingTeam } = ball;
      const finished = groups.length > 0 || (ball.legal && ball.ballInOver === 6);
      groups.push({ key, innings, over, battingTeam, finished, balls: [ball] });
    }
  }
  return groups;
}
