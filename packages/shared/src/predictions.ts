import { BUCKETS, type Bucket, bucketForRuns } from "./buckets.ts";
import type { MatchState } from "./match.ts";
import { ALL_OUT, OVERS_PER_INNINGS } from "./scoring.ts";

/** One over of one playing ("run") of a match. */
export interface OverRef {
  run: number;
  innings: number;
  over: number;
}

export interface Prediction extends OverRef {
  bucket: Bucket;
  status: "pending" | "scored" | "void";
  /** Null until scored. */
  points: number | null;
}

export interface LeaderboardRow {
  rank: number;
  name: string;
  points: number;
  /** Predictions with the right bucket. */
  exact: number;
  /** Predictions scored so far. */
  predictions: number;
}

export type OverStatus =
  | { is: "upcoming" }
  | { is: "playing" | "finished"; runs: number }
  /** The innings ended before this over began. */
  | { is: "never bowled" };

/** Where an over stands. Only an upcoming one can be predicted, and only a finished one scored. */
export function overStatus(state: MatchState, innings: number, over: number): OverStatus {
  const played = state.innings.find(({ number }) => number === innings);
  if (!played) return { is: "upcoming" };
  const total = played.overs.find((entry) => entry.over === over);
  if (!total) return { is: played.complete ? "never bowled" : "upcoming" };
  const finished = played.complete || played.legalBalls >= over * 6;
  return { is: finished ? "finished" : "playing", runs: total.runs };
}

/** 10 for the right bucket, 3 for one next to it, otherwise 0. */
export function pointsFor(bucket: Bucket, runs: number): 0 | 3 | 10 {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketForRuns(runs)));
  if (distance === 0) return 10;
  return distance === 1 ? 3 : 0;
}

/**
 * The over to offer fans now. If the innings could end on the next hit or wicket, its next over may
 * never come, so this is already the first over of the next innings, or of the next match.
 */
export function nextOver(state: MatchState, run: number): OverRef {
  const innings = state.innings.at(-1);
  if (!innings || state.result) return { run: run + 1, innings: 1, over: 1 };
  if (innings.overs.length === 0) return { run, innings: innings.number, over: 1 };
  // Between overs, the next over is still upcoming even though the last one is finished.
  const over = Math.floor(innings.legalBalls / 6) + (innings.bowler === null ? 1 : 2);
  const mayEnd =
    over > OVERS_PER_INNINGS ||
    innings.wickets >= ALL_OUT - 1 ||
    (innings.target !== null && innings.target - innings.runs <= 6);
  if (!mayEnd) return { run, innings: innings.number, over };
  return innings.number === 1
    ? { run, innings: 2, over: 1 }
    : { run: run + 1, innings: 1, over: 1 };
}
