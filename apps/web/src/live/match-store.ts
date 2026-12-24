import { applyBall, type Ball, type MatchResult, type MatchState } from "@krikbuzz/shared";
import { type FeedStatus, followMatch, type Leaderboard } from "./feed.ts";

export type { Leaderboard };

/** Balls loaded at first, and each time the fan asks for earlier ones. About five overs. */
const PAGE = 32;
const RETRY_MS = 3000;

export interface LiveMatch {
  state: MatchState;
  seq: number;
  run: number;
  previousResult: MatchResult | null;
  /** This match's balls that have been loaded: whole overs, oldest first, without gaps. */
  balls: Ball[];
  /** False once the first ball of this match is loaded. */
  hasEarlier: boolean;
}

export interface Snapshot {
  match: LiveMatch | null;
  status: FeedStatus;
  /** Why there is no fresh match to show. Loading is tried again by itself. */
  problem: "unreachable" | "not-started" | null;
  /** The latest ball that arrived live, not from loading or catching up. */
  latest: Ball | null;
  /** Null until it has loaded. */
  leaderboard: Leaderboard | null;
}

async function getJson(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

/** Keeps one match current: loads the scorecard once, then applies each live ball to it. */
export class MatchStore {
  readonly #id: string;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot = {
    match: null,
    status: "connecting",
    problem: null,
    latest: null,
    leaderboard: null,
  };
  #controller = new AbortController();
  #stopFeed = () => {};
  #retry: ReturnType<typeof setTimeout> | undefined;

  constructor(id: string) {
    this.#id = id;
  }

  readonly getSnapshot = (): Snapshot => this.#snapshot;

  /** Runs only while someone is listening. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) void this.#load();
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) this.#stop();
    };
  };

  readonly retry = (): void => void this.#load();

  readonly loadEarlier = async (): Promise<void> => {
    const { match } = this.#snapshot;
    const first = match?.balls[0];
    if (!match?.hasEarlier || !first) return;
    const loaded = await this.#fetchBalls(first.seq - 1 - PAGE, match.run, first.seq);
    const now = this.#snapshot.match;
    // The match may have moved on, or ended, while this was loading.
    if (now?.run !== match.run || now.balls[0]?.seq !== first.seq) return;
    this.#set({ match: { ...now, ...loaded, balls: [...loaded.balls, ...now.balls] } });
  };

  #set(change: Partial<Snapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  #stop(): void {
    this.#controller.abort();
    clearTimeout(this.#retry);
    this.#stopFeed();
    this.#stopFeed = () => {};
  }

  /** Balls of one run after `since` and before `before`. */
  async #fetchBalls(since: number, run: number, before: number) {
    const from = Math.max(0, since);
    const path = `/api/matches/${this.#id}/balls?since=${from}`;
    const { balls } = await getJson(path, this.#controller.signal);
    const wanted = (balls as Ball[]).filter((ball) => ball.seq < before);
    const mine = wanted.filter((ball) => ball.run === run);
    const hasEarlier = from > 0 && mine.length === wanted.length;
    if (!hasEarlier) return { balls: mine, hasEarlier };
    // The oldest over may have lost its first balls, and would not add up. Leave it for next time.
    const cut = mine[0];
    const whole = mine.filter((b) => b.over !== cut?.over || b.innings !== cut.innings);
    return { balls: whole, hasEarlier };
  }

  /** Changes come over the live connection. This is for the start, and after being away. */
  async #loadLeaderboard(): Promise<void> {
    try {
      const path = `/api/matches/${this.#id}/leaderboard`;
      this.#set({ leaderboard: await getJson(path, this.#controller.signal) });
    } catch {
      // The next finished over brings a new one.
    }
  }

  async #load(): Promise<void> {
    this.#stop();
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    try {
      const { match } = await getJson(`/api/matches/${this.#id}`, signal);
      if (!match.state) {
        this.#set({ problem: "not-started" });
        this.#retryLater();
        return;
      }
      const { state, seq, run, previousResult } = match;
      const recent = await this.#fetchBalls(seq - PAGE, run, seq + 1);
      if (signal.aborted) return;
      this.#set({ problem: null, match: { state, seq, run, previousResult, ...recent } });
      this.#follow(seq);
      void this.#loadLeaderboard();
    } catch {
      if (signal.aborted) return;
      this.#set({ problem: "unreachable" });
      this.#retryLater();
    }
  }

  #retryLater(): void {
    this.#retry = setTimeout(() => void this.#load(), RETRY_MS);
  }

  #follow(since: number): void {
    const { protocol, host } = window.location;
    this.#stopFeed = followMatch({
      url: `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`,
      matchId: this.#id,
      since,
      onStatus: (status) => {
        const wasAway = this.#snapshot.status === "catching-up";
        this.#set({ status });
        if (status === "live" && wasAway) void this.#loadLeaderboard();
      },
      onLeaderboard: ({ run, leaderboard }) => this.#set({ leaderboard: { run, leaderboard } }),
      onBall: (ball) => {
        const { match, status } = this.#snapshot;
        if (!match) return;
        if (ball.run !== match.run) {
          // A new match has begun, with its own teams and toss.
          void this.#load();
          return;
        }
        this.#set({
          latest: status === "live" ? ball : null,
          match: {
            ...match,
            seq: ball.seq,
            state: applyBall(match.state, ball),
            balls: [...match.balls, ball],
          },
        });
      },
    });
  }
}
