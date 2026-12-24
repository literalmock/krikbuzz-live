import type { Ball, InningsSummary, MatchState } from "@krikbuzz/shared";
import { ALL_OUT, OVERS_PER_INNINGS } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { answerTo } from "../ask/queries.ts";

interface Row {
  run_no: number;
  innings: number;
  state: MatchState;
  summary: string;
  highlights: string[];
  source: InningsSummary["source"];
}

function toSummary({ run_no, innings, state, summary, highlights, source }: Row): InningsSummary {
  const card = state.innings[innings - 1];
  return {
    run: run_no,
    innings,
    battingTeam: card?.battingTeam ?? "",
    score: card ? `${card.runs}/${card.wickets}` : "",
    summary,
    highlights,
    source,
  };
}

/** The summary that stands until the AI has written one, straight from the scorecard. */
export function plainSummary(state: MatchState, innings: 1 | 2) {
  const data = { state, balls: [], previousResult: null };
  return {
    summary: answerTo({ query: "score", innings }, data),
    highlights: (["top_scorer", "top_bowler", "best_over"] as const).map((query) =>
      answerTo({ query, innings }, data),
    ),
  };
}

export const endsInnings = ({ score }: Ball): boolean =>
  score.wickets === ALL_OUT ||
  score.overs === `${OVERS_PER_INNINGS}.0` ||
  (score.target !== null && score.runs >= score.target);

/** The latest two, newest first: often an innings of this match and one of the match before. */
export async function latestSummaries(db: Pool, matchId: string): Promise<InningsSummary[]> {
  const { rows } = await db.query<Row>(
    `SELECT r.run_no, r.state, s.innings, s.summary, s.highlights, s.source
     FROM innings_summaries s JOIN match_runs r ON r.id = s.run_id
     WHERE r.match_id = $1 ORDER BY r.run_no DESC, s.innings DESC LIMIT 2`,
    [matchId],
  );
  return rows.map(toSummary);
}
