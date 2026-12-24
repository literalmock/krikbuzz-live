import { type Ball, ballLabel, describe, surname } from "@krikbuzz/shared";
import { z } from "zod";
import type { AskJson } from "../ai/ask-json.ts";
import { problemWith } from "./fact-check.ts";

const TIMEOUT_MS = 15_000;

const INSTRUCTIONS = `You are a live cricket commentator. Write one sentence of 8 to 22 words for each ball: vivid, varied and easy to read.

Use only the facts given for that ball:
- Say what happened in "result". If it is a wicket, say who is out and how, as given.
- Name the batter, the bowler or both by surname, exactly as given. Runs are scored by the batter, off the bowler.
- You may give the team score, but not on every ball. Copy it exactly, such as "52/2", never in words. Leave out the batter's own total, because it is not given.
- Express energy through verbs and rhythm, such as "keeps the board moving", "makes no mistake", "gives nothing away".

Never add anything the facts do not say: no shot names, field positions, ball type, length or speed, crowd, umpire, milestones, "off the mark", history, or a player's form. Do not mention wickets unless this ball took one.

Answer with JSON only: {"lines":[{"id":<id>,"text":"<sentence>"}]}, with one line for every ball.`;

const answerSchema = z.object({
  lines: z.array(z.object({ id: z.number(), text: z.string() })),
});

export interface BallToDescribe {
  ball: Ball;
  /** Everyone in both teams. */
  players: string[];
}

/**
 * Writes a line for each ball. A line that does not match its ball comes back as null, with the
 * reason. Throws if the AI cannot be asked.
 */
export async function writeLines(
  ask: AskJson,
  balls: BallToDescribe[],
): Promise<{ text: string | null; problem: string | null }[]> {
  const facts = balls.map(({ ball }, id) => ({
    id,
    bowler: surname(ball.bowler),
    batter: surname(ball.striker),
    result: describe(ball).replace(/[A-Z]\w+ (?=[A-Z])/g, ""), // Surnames only.
    team: ball.battingTeam,
    score: `${ball.score.runs}/${ball.score.wickets}`,
    ball: ballLabel(ball),
  }));
  const answer = answerSchema.parse(
    await ask(
      {
        system: INSTRUCTIONS,
        user: JSON.stringify(facts),
        maxTokens: 100 + 80 * balls.length,
        temperature: 0.9,
      },
      TIMEOUT_MS,
    ),
  );
  return balls.map(({ ball, players }, id) => {
    const text = answer.lines.find((line) => line.id === id)?.text.trim();
    const problem = text ? problemWith(text, ball, players) : "missing";
    return { text: problem ? null : (text ?? null), problem };
  });
}
