import type { Ball, MatchState } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { z } from "zod";
import type { AskJson } from "../ai/ask-json.ts";
import { isGrounded } from "../ask/ask.ts";
import { inningsFactsOf } from "../ask/facts.ts";
import type { MatchData } from "../ask/queries.ts";
import { INVENTED } from "../commentary/fact-check.ts";
import { latestSummaries } from "./summaries.ts";

const TIMEOUT_MS = 20_000;
const MAX_REFUSED = 5;

const INSTRUCTIONS = `You are a cricket writer. An innings of a T20 match has just ended. From the numbered facts, write:
- a summary of 2 sentences, at most 45 words, that tells the story of the innings: the total, and who or what shaped it
- exactly 3 highlights, each one short sentence about a different moment or player, such as the best batter, the best bowler, a costly over or a key wicket. Do not repeat the summary's wording.

Write vivid, plain English. Use only the facts:
- Copy numbers from the facts as digits. Never calculate a new number, not even a sum, a share or a gap.
- Write player and team names exactly as in the facts.
- Never add shot names, field positions, ball types, pace, crowd, pitch, milestones, partnerships, records or a prediction.
- Never use drive, drove, cut, pull, hook, sweep, edge, pace, record or length in any sense.
- Say who won only if a fact says it.
- "sources" lists the numbers of every fact that a sentence uses. Every name and number has to be in those facts.

Answer with JSON only: {"summary":{"text":"...","sources":[1]},"highlights":[{"text":"...","sources":[2]},{"text":"...","sources":[3]},{"text":"...","sources":[4]}]}`;

const line = z.object({
  text: z.string().trim().min(15).max(400),
  sources: z.array(z.int()).min(1).max(30),
});
const replySchema = z.object({ summary: line, highlights: z.array(line).length(3) });

export type Written = { summary: string; highlights: string[] } | { problem: string };

/** Writes about one finished innings. Throws if the AI cannot be asked. */
export async function writeAbout(ask: AskJson, data: MatchData, innings: 1 | 2): Promise<Written> {
  const { headline, details } = inningsFactsOf(data, innings);
  const facts = [...headline, ...details];
  const players = data.state.teams.flatMap((team) => team.players);
  const answer = await ask(
    {
      system: INSTRUCTIONS,
      user: facts.map((fact, i) => `${i + 1}. ${fact}`).join("\n"),
      maxTokens: 900,
      temperature: 0.6,
    },
    TIMEOUT_MS,
  );
  const reply = replySchema.safeParse(answer);
  if (!reply.success) return { problem: "format" };
  const { summary, highlights } = reply.data;
  for (const { text, sources } of [summary, ...highlights]) {
    // The headline is what the whole piece is about, and is often left out of the sources.
    const used = [...headline, ...sources.flatMap((number) => facts[number - 1] ?? [])];
    if (!isGrounded(text, used, players)) return { problem: `not in the facts: ${text}` };
    if (INVENTED.test(text)) return { problem: `invented detail: ${text}` };
  }
  const texts = highlights.map(({ text }) => text);
  if (new Set(texts).size < 3) return { problem: "repeated highlight" };
  return { summary: summary.text, highlights: texts };
}

interface Options {
  db: Pool;
  ask: AskJson;
  publish: (matchId: string, message: object) => void;
  log: { warn(details: object, message: string): void };
}

/** Writes the newest summary that still waits for the AI. Returns whether it did. */
export async function writeSummary({ db, ask, publish, log }: Options): Promise<boolean> {
  const { rows } = await db.query<{
    run_id: string;
    match_id: string;
    innings: 1 | 2;
    state: MatchState;
  }>(
    `SELECT s.run_id, s.innings, r.match_id, r.state
     FROM innings_summaries s JOIN match_runs r ON r.id = s.run_id
     WHERE s.source = 'template' AND s.refused < ${MAX_REFUSED}
     ORDER BY s.run_id DESC, s.innings DESC LIMIT 1`,
  );
  const [row] = rows;
  if (!row) return false;
  const { run_id, match_id, innings, state } = row;
  const balls = await db.query<{ data: Ball }>(
    "SELECT data FROM balls WHERE run_id = $1 AND innings = $2 ORDER BY seq",
    [run_id, innings],
  );
  const data = { state, balls: balls.rows.map((ball) => ball.data), previousResult: null };
  const written = await writeAbout(ask, data, innings);
  if ("problem" in written) {
    log.warn({ run: run_id, innings, problem: written.problem }, "Innings summary refused");
    await db.query(
      "UPDATE innings_summaries SET refused = refused + 1 WHERE run_id = $1 AND innings = $2",
      [run_id, innings],
    );
    return false;
  }
  await db.query(
    `UPDATE innings_summaries SET summary = $3, highlights = $4, source = 'ai'
     WHERE run_id = $1 AND innings = $2`,
    [run_id, innings, written.summary, JSON.stringify(written.highlights)],
  );
  await announceSummary(db, match_id, publish);
  return true;
}

/** Sends the newest summary to everyone watching. */
export async function announceSummary(
  db: Pool,
  matchId: string,
  publish: Options["publish"],
): Promise<void> {
  const [newest] = await latestSummaries(db, matchId);
  if (newest) publish(matchId, { type: "innings_summary", ...newest });
}
