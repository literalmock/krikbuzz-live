import type { Pool } from "pg";
import { type LeaderLog, pause, runAsLeader } from "../db/leader.ts";
import type { Moderator } from "./moderator.ts";

const LOCK_ID = 727_004;
const BATCH = 20;

interface Options {
  db: Pool;
  moderator: Moderator;
  publish: (matchId: string, message: object) => void;
  log: LeaderLog;
  intervalMs?: number;
}

/**
 * Asks the AI about messages that only the word filter saw, and removes those it blocks. Returns
 * how many it settled: 0 when there are none, or while the AI is still away.
 */
export async function recheckOnce({ db, moderator, publish }: Omit<Options, "log">) {
  const { rows } = await db.query<{ id: string; match_id: string; body: string }>(
    `SELECT id, match_id, body FROM chat_messages
     WHERE moderated_by = 'local' AND status = 'visible' ORDER BY id LIMIT ${BATCH}`,
  );
  if (rows.length === 0) return 0;
  const verdicts = await moderator.recheck(rows.map(({ body }) => body));
  if (!verdicts) return 0;
  const blocked = rows.filter((_, i) => verdicts[i]);
  await db.query(
    `UPDATE chat_messages SET moderated_by = 'ai',
       status = CASE WHEN id = ANY($2::bigint[]) THEN 'removed' ELSE status END
     WHERE id = ANY($1::bigint[])`,
    [rows.map(({ id }) => id), blocked.map(({ id }) => id)],
  );
  for (const { id, match_id } of blocked) publish(match_id, { type: "chat_removed", id });
  return rows.length;
}

/** Runs the check above now and then, on one instance. Returns a function that stops it. */
export function startRechecker(options: Options): () => Promise<void> {
  const { db, log, intervalMs = 60_000 } = options;
  return runAsLeader({ db, log, name: "Chat recheck", lockId: LOCK_ID }, async (client, signal) => {
    while (!signal.aborted) {
      await client.query("SELECT 1"); // Fails if the lock was lost with the connection.
      await recheckOnce(options);
      await pause(intervalMs, signal);
    }
  });
}
