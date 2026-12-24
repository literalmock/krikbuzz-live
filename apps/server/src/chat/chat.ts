import type { ChatMessage } from "@krikbuzz/shared";
import type { Pool } from "pg";
import type { Verdict } from "./moderator.ts";

const LATEST = 50;

interface Row {
  id: string;
  name: string;
  body: string;
  ball: string | null;
  created_at: Date;
}
const SELECT = `
  SELECT c.id, u.name, c.body, c.created_at,
         (b.over - 1) || '.' || (b.data->>'ballInOver') AS ball
  FROM chat_messages c
  JOIN users u ON u.id = c.user_id
  LEFT JOIN balls b ON b.match_id = c.match_id AND b.seq = c.ball_seq`;

const toMessage = ({ id, name, body, ball, created_at }: Row): ChatMessage => ({
  id,
  user: { name },
  text: body,
  ball,
  ts: created_at.toISOString(),
});

/** The latest messages, oldest first. Null if there is no such match. */
export async function latestMessages(db: Pool, matchId: string): Promise<ChatMessage[] | null> {
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE c.match_id = $1 AND c.status = 'visible' ORDER BY c.id DESC LIMIT ${LATEST}`,
    [matchId],
  );
  if (rows.length === 0) {
    const match = await db.query("SELECT 1 FROM matches WHERE id = $1", [matchId]);
    if (match.rowCount === 0) return null;
  }
  return rows.reverse().map(toMessage);
}

export async function saveMessage(
  db: Pool,
  message: { matchId: string; userId: string; text: string; by: Verdict["by"] },
): Promise<ChatMessage> {
  const saved = await db.query<{ id: string }>(
    `INSERT INTO chat_messages (match_id, user_id, body, moderated_by, ball_seq)
     SELECT id, $2, $3, $4, nullif(last_seq, 0) FROM matches WHERE id = $1 RETURNING id`,
    [message.matchId, message.userId, message.text, message.by],
  );
  const { rows } = await db.query<Row>(`${SELECT} WHERE c.id = $1`, [saved.rows[0]?.id]);
  if (!rows[0]) throw new Error("The message was not stored");
  return toMessage(rows[0]);
}
