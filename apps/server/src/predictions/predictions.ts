import {
  type Bucket,
  type LeaderboardRow,
  type MatchState,
  type OverRef,
  overStatus,
  type Prediction,
  pointsFor,
} from "@krikbuzz/shared";
import type { Pool } from "pg";

const LEADERBOARD_SIZE = 50;

/** Leaves out `run` to mean the match being played, or the next one once that has ended. */
export type NewPrediction = Omit<OverRef, "run"> & { run?: number | undefined; bucket: Bucket };
export type Refusal = "no-match" | "too-early" | "locked" | "duplicate";

/** Saves a prediction, or says why not. */
export async function predict(
  db: Pool,
  matchId: string,
  userId: string,
  { innings, over, bucket, run: wanted }: NewPrediction,
): Promise<Prediction | Refusal> {
  const client = await db.connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    // The lock that storing a ball takes. The over cannot start between this check and the insert.
    // It is not a shared lock, because a steady stream of those could keep a ball waiting.
    const locked = await client.query("SELECT 1 FROM matches WHERE id = $1 FOR UPDATE", [matchId]);
    if (locked.rowCount === 0) return "no-match";
    // Must be a second statement. One that waited for the lock would still see the old scorecard.
    const playing = await client.query<{ run_no: number; state: MatchState }>(
      `SELECT r.run_no, r.state FROM matches m JOIN match_runs r ON r.id = m.current_run_id
       WHERE m.id = $1`,
      [matchId],
    );
    const match = playing.rows[0];
    const current = match?.run_no ?? 0;
    const next = current + 1;
    const run = wanted ?? (match && !match.state.result ? current : next);
    if (run > next) return "too-early";
    if (run < current) return "locked";
    if (match && run === current) {
      if (overStatus(match.state, innings, over).is !== "upcoming") return "locked";
    }
    const { rowCount } = await client.query(
      `INSERT INTO predictions (user_id, match_id, run_no, innings, over, bucket)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [userId, matchId, run, innings, over, bucket],
    );
    if (rowCount === 0) return "duplicate";
    await client.query("COMMIT");
    return { run, innings, over, bucket, status: "pending", points: null };
  } catch (error) {
    broken = true;
    throw error;
  } finally {
    // Ends the transaction if it is still open. After a commit it does nothing.
    if (!broken) await client.query("ROLLBACK").catch(() => (broken = true));
    client.release(broken);
  }
}

/** One fan's predictions for the current run, and for the next one. Newest over first. */
export async function predictionsOf(db: Pool, matchId: string, userId: string) {
  const { rows } = await db.query<Prediction>(
    `SELECT p.run_no AS run, p.innings, p.over, p.bucket, p.status, p.points
     FROM predictions p
     JOIN matches m ON m.id = p.match_id
     LEFT JOIN match_runs r ON r.id = m.current_run_id
     WHERE p.match_id = $1 AND p.user_id = $2 AND p.run_no >= coalesce(r.run_no, 0)
     ORDER BY p.run_no DESC, p.innings DESC, p.over DESC`,
    [matchId, userId],
  );
  return rows;
}

/** The best fans of the current run. Equal points are split by exact hits; if still equal, a tie. */
export async function leaderboard(
  db: Pool,
  matchId: string,
): Promise<{ run: number | null; leaderboard: LeaderboardRow[] } | null> {
  const current = await db.query<{ run: number | null }>(
    `SELECT r.run_no AS run FROM matches m
     LEFT JOIN match_runs r ON r.id = m.current_run_id WHERE m.id = $1`,
    [matchId],
  );
  if (!current.rows[0]) return null;
  const { run } = current.rows[0];
  const { rows } = await db.query<LeaderboardRow>(
    `SELECT rank() OVER (ORDER BY t.points DESC, t.exact DESC)::int AS rank,
            u.name, t.points, t.exact, t.predictions
     FROM (
       SELECT user_id, sum(points)::int AS points,
              count(*) FILTER (WHERE points = 10)::int AS exact, count(*)::int AS predictions
       FROM predictions WHERE match_id = $1 AND run_no = $2 AND status = 'scored'
       GROUP BY user_id
     ) t JOIN users u ON u.id = t.user_id
     ORDER BY t.points DESC, t.exact DESC, u.name, u.id LIMIT ${LEADERBOARD_SIZE}`,
    [matchId, run],
  );
  return { run, leaderboard: rows };
}

/**
 * Scores every waiting prediction whose over is done. Safe to run at any time and more than once:
 * whatever a failure leaves behind is picked up by the next call. Returns how many were settled.
 */
export async function settle(db: Pool, matchId: string): Promise<number> {
  const waiting = await db.query<{ run_no: number; innings: number; over: number }>(
    `SELECT DISTINCT run_no, innings, over FROM predictions
     WHERE match_id = $1 AND status = 'pending'`,
    [matchId],
  );
  if (waiting.rows.length === 0) return 0;
  const runs = await db.query<{ run_no: number; state: MatchState }>(
    "SELECT run_no, state FROM match_runs WHERE match_id = $1 AND run_no = ANY ($2)",
    [matchId, [...new Set(waiting.rows.map((row) => row.run_no))]],
  );
  const states = new Map(runs.rows.map((row) => [row.run_no, row.state]));

  let settled = 0;
  for (const { run_no, innings, over } of waiting.rows) {
    const state = states.get(run_no);
    const status = state && overStatus(state, innings, over);
    if (status?.is !== "finished" && status?.is !== "never bowled") continue;
    const points = (bucket: Bucket) =>
      status.is === "finished" ? pointsFor(bucket, status.runs) : null;
    const { rowCount } = await db.query(
      `UPDATE predictions
       SET status = $5,
           points = CASE bucket WHEN '0-5' THEN $6 WHEN '6-10' THEN $7 ELSE $8 END::smallint
       WHERE match_id = $1 AND run_no = $2 AND innings = $3 AND over = $4 AND status = 'pending'`,
      [
        matchId,
        run_no,
        innings,
        over,
        status.is === "finished" ? "scored" : "void",
        points("0-5"),
        points("6-10"),
        points("11+"),
      ],
    );
    settled += rowCount ?? 0;
  }
  return settled;
}
