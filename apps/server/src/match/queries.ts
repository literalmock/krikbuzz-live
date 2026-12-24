import { currentInnings, type MatchResult, type MatchState, scoreOf } from "@krikbuzz/shared";
import type { Pool } from "pg";

const PAGE_SIZE = 1000;

interface MatchRow {
  id: string;
  home_team: string;
  away_team: string;
  status: string;
  last_seq: string;
  run_no: number | null;
  state: MatchState | null;
}

// One statement, so the scoreboard and its seq always belong together.
const SELECT_MATCH = `
  SELECT m.id, m.home_team, m.away_team, m.status, m.last_seq, r.run_no, r.state
  FROM matches m LEFT JOIN match_runs r ON r.id = m.current_run_id`;

function summary(row: MatchRow) {
  const innings = row.state && currentInnings(row.state);
  return {
    id: row.id,
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    status: row.status,
    seq: Number(row.last_seq),
    run: row.run_no,
    innings: innings?.number ?? null,
    battingTeam: innings?.battingTeam ?? null,
    score: innings ? scoreOf(innings) : null,
    result: row.state?.result ?? null,
  };
}

export async function listMatches(db: Pool) {
  const { rows } = await db.query<MatchRow>(`${SELECT_MATCH} ORDER BY m.created_at, m.id`);
  return rows.map(summary);
}

/** The match with its full scorecard. Applying balls after `seq` to `state` keeps it current. */
export async function getMatch(db: Pool, id: string) {
  const { rows } = await db.query<MatchRow & { previous_result: MatchResult | null }>(
    `SELECT current.*, previous.state->'result' AS previous_result
     FROM (${SELECT_MATCH} WHERE m.id = $1) current
     LEFT JOIN match_runs previous
       ON previous.match_id = current.id AND previous.run_no = current.run_no - 1`,
    [id],
  );
  const row = rows[0];
  // The next match starts seconds after one ends, so the last result would be easy to miss.
  return row ? { ...summary(row), state: row.state, previousResult: row.previous_result } : null;
}

export async function lastSeq(db: Pool, id: string): Promise<number | null> {
  const { rows } = await db.query<{ last_seq: string }>(
    "SELECT last_seq FROM matches WHERE id = $1",
    [id],
  );
  return rows[0] ? Number(rows[0].last_seq) : null;
}

/**
 * Yields each stored ball after `since`, up to and including `until`, as JSON text in pages.
 * Paging keeps a replay of the whole history out of memory.
 */
export async function* ballPages(
  db: Pool,
  matchId: string,
  since: number,
  until: number,
): AsyncGenerator<string[]> {
  let after = since;
  while (after < until) {
    const { rows } = await db.query<{ seq: string; data: string }>(
      `SELECT seq, data::text AS data FROM balls
       WHERE match_id = $1 AND seq > $2 AND seq <= $3 ORDER BY seq LIMIT ${PAGE_SIZE}`,
      [matchId, after, until],
    );
    const last = rows.at(-1);
    if (!last) return;
    yield rows.map((row) => row.data);
    after = Number(last.seq);
  }
}
