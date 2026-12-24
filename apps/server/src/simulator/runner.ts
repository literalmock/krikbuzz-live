import { setTimeout as sleep } from "node:timers/promises";
import type { Ball } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { bowl } from "../match/bowl.ts";
import { AWAY, HOME } from "./teams.ts";

export const DEMO_MATCH_ID = "demo";
const LOCK_ID = 727_002;

interface Options {
  db: Pool;
  log: { info(message: string): void; error(error: unknown, message: string): void };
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
  const { db, log, onBall, intervalMs = 2500, retryMs = 500 } = options;
  const controller = new AbortController();
  const { signal } = controller;
  const pause = (ms: number) => sleep(ms, undefined, { signal }).catch(() => {});

  async function lead() {
    const client = await db.connect();
    client.on("error", (error) => log.error(error, "Simulator lost its database connection"));
    try {
      const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS leader", [LOCK_ID]);
      if (!rows[0].leader) return;
      log.info("Simulator started");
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
        await pause(Math.max(0, next - Date.now()));
      }
    } finally {
      client.release(true); // Closing the connection releases the lock.
    }
  }

  const running = (async () => {
    while (!signal.aborted) {
      await lead().catch((error) => log.error(error, "Simulator failed, retrying"));
      if (!signal.aborted) await pause(retryMs);
    }
  })();

  return async () => {
    controller.abort();
    await running;
  };
}
