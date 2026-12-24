import { setTimeout as sleep } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";

export interface LeaderLog {
  info(message: string): void;
  error(error: unknown, message: string): void;
}

/** Waits, or returns at once when stopped. */
export const pause = (ms: number, signal: AbortSignal) =>
  sleep(ms, undefined, { signal }).catch(() => {});

interface Options {
  db: Pool;
  log: LeaderLog;
  /** Shown in the log. */
  name: string;
  /** A database lock that picks one instance. Different for each kind of work. */
  lockId: number;
  retryMs?: number;
}

/**
 * Runs `work` on one instance at a time. Every instance can call this: the one that holds the lock
 * works, and another takes over if it dies. Returns a function that stops it.
 */
export function runAsLeader(
  { db, log, name, lockId, retryMs = 500 }: Options,
  work: (client: PoolClient, signal: AbortSignal) => Promise<void>,
): () => Promise<void> {
  const controller = new AbortController();
  const { signal } = controller;

  async function lead() {
    const client = await db.connect();
    client.on("error", (error) => log.error(error, `${name} lost its database connection`));
    try {
      const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS leader", [lockId]);
      if (!rows[0].leader) return;
      log.info(`${name} started`);
      await work(client, signal);
    } finally {
      client.release(true); // Closing the connection releases the lock.
    }
  }

  const running = (async () => {
    while (!signal.aborted) {
      await lead().catch((error) => log.error(error, `${name} failed, retrying`));
      if (!signal.aborted) await pause(retryMs, signal);
    }
  })();

  return async () => {
    controller.abort();
    await running;
  };
}
