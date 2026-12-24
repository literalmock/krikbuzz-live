import type { Ball, MatchState } from "@krikbuzz/shared";
import type { Pool } from "pg";
import type { AskJson } from "../ai/ask-json.ts";
import { type LeaderLog, pause, runAsLeader } from "../db/leader.ts";
import { writeSummary } from "../summary/writer.ts";
import { writeLines } from "./writer.ts";

const LOCK_ID = 727_003;
/** More than are bowled between two requests, so that a backlog shrinks. */
const BATCH = 8;
/** After this many refused lines, the plain one stays. */
const MAX_REFUSED = 5;

interface Options {
  db: Pool;
  ask: AskJson;
  publish: (matchId: string, message: object) => void;
  log: LeaderLog & { warn(details: object, message: string): void };
  /** The free limit is 14,400 requests a day, or one every 6 s. */
  intervalMs?: number;
}

/** Writes AI lines for the newest balls without one. Returns how many it wrote. */
export async function writeCommentary({ db, ask, publish, log }: Options): Promise<number> {
  const { rows } = await db.query<{ data: Ball; teams: MatchState["teams"] }>(
    `SELECT b.data, r.state->'teams' AS teams
     FROM commentary c
     JOIN balls b ON b.match_id = c.match_id AND b.seq = c.seq
     JOIN match_runs r ON r.id = b.run_id
     WHERE c.source = 'template' AND c.refused < ${MAX_REFUSED}
     ORDER BY c.seq DESC LIMIT ${BATCH}`,
  );
  if (rows.length === 0) return 0;
  const balls = rows.map(({ data, teams }) => ({
    ball: data,
    players: teams.flatMap((team) => team.players),
  }));
  const lines = await writeLines(ask, balls);
  let written = 0;
  for (const [i, { ball }] of balls.entries()) {
    const { matchId, seq } = ball;
    const { text = null, problem } = lines[i] ?? {};
    if (text === null) {
      await db.query(
        "UPDATE commentary SET refused = refused + 1 WHERE match_id = $1 AND seq = $2",
        [matchId, seq],
      );
      log.warn({ seq, problem }, "Commentary line refused");
      continue;
    }
    await db.query(
      "UPDATE commentary SET body = $3, source = 'ai' WHERE match_id = $1 AND seq = $2",
      [matchId, seq, text],
    );
    publish(matchId, { type: "commentary", seq, text, source: "ai" });
    written++;
  }
  return written;
}

/** Keeps writing, away from the ball itself, so a slow AI cannot delay the score. */
export function startCommentary(options: Options): () => Promise<void> {
  const { db, log, intervalMs = 7500 } = options;
  return runAsLeader({ db, log, name: "Commentary", lockId: LOCK_ID }, async (client, signal) => {
    while (!signal.aborted) {
      const started = Date.now();
      await client.query("SELECT 1"); // Fails if the lock was lost with the connection.
      try {
        await writeCommentary(options);
        await writeSummary(options);
      } catch (error) {
        // A model that did not answer has already been logged.
        log.warn({ reason: (error as Error).name }, "Commentary has to wait");
      }
      await pause(Math.max(0, started + intervalMs - Date.now()), signal);
    }
  });
}
