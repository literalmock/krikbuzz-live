/** Match data shapes shared by the server, the API and the web client. */

export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketKind = "bowled" | "caught" | "lbw" | "stumped" | "runout";

export interface Wicket {
  kind: WicketKind;
  playerOut: string;
  /** Catcher, keeper or thrower. Null for bowled and lbw. */
  fielder: string | null;
}

/** What happened on one delivery, before it is given a place in the match. */
export interface Delivery {
  striker: string;
  nonStriker: string;
  bowler: string;
  runs: { batter: number; extras: number };
  extraType: ExtraType | null;
  wicket: Wicket | null;
}

export interface Score {
  runs: number;
  wickets: number;
  /** Cricket notation: completed overs, then legal balls, such as "6.3". */
  overs: string;
  runRate: number;
  target: number | null;
}

/** Where a delivery sits in the match, worked out by the scoring engine. */
export interface Placement {
  innings: number;
  /** Starts at 1, and means the same as `over` in the predictions API. */
  over: number;
  /** Starts at 1. A ball bowled again after a wide or no-ball keeps its number. */
  ballInOver: number;
  legal: boolean;
  battingTeam: string;
}

/** One stored delivery, exactly as sent by the API and the WebSocket. */
export interface Ball extends Omit<Delivery, "runs">, Placement {
  type: "ball";
  seq: number;
  matchId: string;
  /** Which playing of the match this is. The demo starts a new run when one ends. */
  run: number;
  runs: { batter: number; extras: number; total: number };
  /** The score after this ball. */
  score: Score;
  ts: string;
}

export interface Team {
  name: string;
  /** In batting order. */
  players: string[];
}

export interface BatterCard {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissal: (Wicket & { bowler: string }) | null;
}

export interface BowlerCard {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  maidens: number;
}

export interface OverTotal {
  over: number;
  bowler: string;
  runs: number;
  wickets: number;
  /** Runs charged to the bowler, used for maidens. */
  conceded: number;
}

export interface Innings {
  number: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: Record<ExtraType, number>;
  target: number | null;
  /** Batters who have come to the crease, in order. */
  batters: BatterCard[];
  /** Bowlers used, in order. */
  bowlers: BowlerCard[];
  overs: OverTotal[];
  striker: string | null;
  nonStriker: string | null;
  /** Null between overs, until the next over's first ball. */
  bowler: string | null;
  complete: boolean;
}

export interface MatchResult {
  /** Null for a tie. */
  winner: string | null;
  text: string;
}

export interface MatchState {
  /** The side batting first comes first. */
  teams: [Team, Team];
  innings: Innings[];
  result: MatchResult | null;
}
