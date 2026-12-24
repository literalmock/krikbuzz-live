import { type Ball, describe, type MatchState, play } from "@krikbuzz/shared";
import type { ClientBase } from "pg";
import { newDemoMatch, nextDelivery, type Random } from "../simulator/engine.ts";
import { plainSummary } from "../summary/summaries.ts";

/**
 * Bowls and stores one ball, starting a new run if the last match has ended.
 * Returns only after commit, so a ball that is broadcast can always be replayed.
 */
export async function bowl(
  client: ClientBase,
  matchId: string,
  random: Random = Math.random,
): Promise<Ball> {
  await client.query("BEGIN");
  try {
    // This lock puts balls in order. Predictions take it too, so an over closes fairly.
    const match = await client.query<{ last_seq: string; current_run_id: string | null }>(
      "SELECT last_seq, current_run_id FROM matches WHERE id = $1 FOR UPDATE",
      [matchId],
    );
    const row = match.rows[0];
    if (!row) throw new Error(`Unknown match: ${matchId}`);
    const seq = Number(row.last_seq) + 1;

    let run: { id: string; run_no: number; state: MatchState } | undefined;
    if (row.current_run_id) {
      const current = await client.query("SELECT id, run_no, state FROM match_runs WHERE id = $1", [
        row.current_run_id,
      ]);
      run = current.rows[0];
    }
    if (!run || run.state.result) {
      const created = await client.query(
        "INSERT INTO match_runs (match_id, run_no, state) VALUES ($1, $2, $3) RETURNING id, run_no, state",
        [matchId, (run?.run_no ?? 0) + 1, JSON.stringify(newDemoMatch(random))],
      );
      run = created.rows[0] as NonNullable<typeof run>;
    }

    const delivery = nextDelivery(run.state, random);
    const { state, placement, score } = play(run.state, delivery);
    const { batter, extras } = delivery.runs;
    const ball: Ball = {
      type: "ball",
      seq,
      matchId,
      run: run.run_no,
      ...placement,
      ...delivery,
      runs: { batter, extras, total: batter + extras },
      score,
      ts: new Date().toISOString(),
    };

    await client.query(
      "INSERT INTO balls (match_id, seq, run_id, innings, over, data) VALUES ($1, $2, $3, $4, $5, $6)",
      [matchId, seq, run.id, ball.innings, ball.over, JSON.stringify(ball)],
    );
    // The plain line stands until the AI has written a better one, so no ball is ever forgotten.
    await client.query("INSERT INTO commentary (match_id, seq, body) VALUES ($1, $2, $3)", [
      matchId,
      seq,
      describe(ball),
    ]);
    const ended = state.innings[ball.innings - 1]?.complete === true;
    if (ended) {
      const { summary, highlights } = plainSummary(state, ball.innings === 1 ? 1 : 2);
      await client.query(
        "INSERT INTO innings_summaries (run_id, innings, summary, highlights) VALUES ($1, $2, $3, $4)",
        [run.id, ball.innings, summary, JSON.stringify(highlights)],
      );
    }
    await client.query(
      "UPDATE match_runs SET state = $2, completed_at = CASE WHEN $3 THEN now() END WHERE id = $1",
      [run.id, JSON.stringify(state), state.result !== null],
    );
    await client.query("UPDATE matches SET last_seq = $2, current_run_id = $3 WHERE id = $1", [
      matchId,
      seq,
      run.id,
    ]);
    await client.query("COMMIT");
    return ball;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}
