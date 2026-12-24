import type { Ball } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { type LeaderLog, pause, runAsLeader } from "../db/leader.ts";
import { bowl } from "../match/bowl.ts";
import { AWAY, HOME } from "./teams.ts";

export const DEMO_MATCH_ID = "demo";
const LOCK_ID = 727_002;

interface Options {
  db: Pool;
  log: LeaderLog;
  onBall?: (ball: Ball) => void;
  /** Must stay under 3 s, the longest gap the brief allows. */
  intervalMs?: number;
  retryMs?: number;
}

/**
 * Keeps the demo match live. Every instance can run this: a database lock picks the one that bowls,
 * and another takes over if it dies. Returns a function that stops it.
 */
export function startSimulator(options: Options): () => Promise<void> {
  const { db, log, onBall, intervalMs = 2500, retryMs } = options;
  return runAsLeader(
    { db, log, name: "Simulator", lockId: LOCK_ID, retryMs },
    async (client, signal) => {
      await client.query(
        `INSERT INTO matches (id, home_team, away_team, status) VALUES ($1, $2, $3, 'live')
       ON CONFLICT (id) DO NOTHING`,
        [DEMO_MATCH_ID, HOME.name, AWAY.name],
      );
      let next = Date.now();
      while (!signal.aborted) {
        // Bowling on the connection that holds the lock means losing the lock also stops play.
        const ball = await bowl(client, DEMO_MATCH_ID);
        onBall?.(ball);
        // Timed from the schedule, not from the last ball, so delays do not add up.
        next = Math.max(next + intervalMs, Date.now());
        await pause(Math.max(0, next - Date.now()), signal);
      }
    },
  );
}
