import type { Pool } from "pg";
import { leaderboard, settle } from "./predictions.ts";

interface Options {
  db: Pool;
  publish: (matchId: string, message: object) => void;
  log: { error(error: unknown, message: string): void };
}

/**
 * Returns a function to call after each ball. It scores finished overs and sends out the new
 * leaderboard, on its own time: the ball has already gone to the fans.
 */
export function createSettler({ db, publish, log }: Options): (matchId: string) => Promise<void> {
  const busy = new Set<string>();
  return async (matchId) => {
    if (busy.has(matchId)) return; // The next ball tries again.
    busy.add(matchId);
    try {
      if ((await settle(db, matchId)) === 0) return;
      const board = await leaderboard(db, matchId);
      if (board) publish(matchId, { type: "leaderboard", ...board });
    } catch (error) {
      log.error(error, "Could not score predictions, will try again after the next ball");
    } finally {
      busy.delete(matchId);
    }
  };
}
