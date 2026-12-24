import type { Ball, BatterCard, Innings, MatchState } from "@krikbuzz/shared";
import { currentInnings, describe, OVERS_PER_INNINGS, plural, runRate } from "@krikbuzz/shared";

/** The short code on scoreboards: "Chennai Comets" is "CHE". */
export const codeOf = (team: string) => team.slice(0, 3).toUpperCase();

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
