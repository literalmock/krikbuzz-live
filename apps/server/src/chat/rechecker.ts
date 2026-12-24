import { setTimeout as sleep } from "node:timers/promises";
import type { Pool } from "pg";
import type { Moderator } from "./moderator.ts";

const BATCH = 20;

interface Options {
  db: Pool;
  moderator: Moderator;
  publish: (matchId: string, message: object) => void;
  log: { error(error: unknown, message: string): void };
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

/** Runs the check above now and then. Returns a function that stops it. */
export function startRechecker(options: Options): () => Promise<void> {
  const { log, intervalMs = 60_000 } = options;
  const controller = new AbortController();
  const { signal } = controller;
  const running = (async () => {
    while (!signal.aborted) {
      await recheckOnce(options).catch((error) => log.error(error, "Chat recheck failed"));
      await sleep(intervalMs, undefined, { signal }).catch(() => {});
    }
  })();
  return async () => {
    controller.abort();
    await running;
  };
}
