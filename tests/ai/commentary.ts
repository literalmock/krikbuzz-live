/* Asks the real AI about 24 balls of every kind. Needs GEMINI_API_KEY and uses 6 requests. */
import { describe as describeBall } from "@krikbuzz/shared";
import { createAskJson } from "../../apps/server/src/ai/ask-json.ts";
import { modelsFor } from "../../apps/server/src/ai/models.ts";
import { writeLines } from "../../apps/server/src/commentary/writer.ts";
import { loadConfig } from "../../apps/server/src/config.ts";
import { sampleMatch } from "./sample-match.ts";

const config = loadConfig();
const models = modelsFor(config.COMMENTARY_MODELS, config);
const log = { warn: (details: object, message: string) => console.warn(message, details) };
// Remembers the raw answers, to show what was refused.
const raw = new Map<string, string>();
const real = createAskJson({ models, log });
if (!real) throw new Error("Set GEMINI_API_KEY in .env first");

const { state, balls } = sampleMatch();
const players = state.teams.flatMap((team) => team.players);
const kinds = new Map<string, typeof balls>();
for (const ball of balls) {
  const kind = ball.wicket?.kind ?? ball.extraType ?? String(ball.runs.batter);
  kinds.set(kind, [...(kinds.get(kind) ?? []), ball]);
}
// Some of each kind, so rare ones are covered.
const chosen: typeof balls = [];
for (let i = 0; chosen.length < 24; i++) {
  chosen.push(...[...kinds.values()].flatMap((list) => list[i] ?? []));
}
chosen.length = 24;
const batches = Array.from({ length: 6 }, (_, i) => chosen.slice(i * 4, i * 4 + 4));
let accepted = 0;
const started = performance.now();
// One after another, as the server does.
for (const [n, batch] of batches.entries()) {
  const ask: typeof real = async (prompt, timeout) => {
    const answer = await real(prompt, timeout);
    for (const { id, text } of (answer as { lines: { id: number; text: string }[] }).lines) {
      raw.set(`${n}.${id}`, text);
    }
    return answer;
  };
  const lines = await writeLines(
    ask,
    batch.map((ball) => ({ ball, players })),
  ).catch(() => batch.map(() => ({ text: null, problem: "the AI did not answer" })));
  for (const [i, { problem }] of lines.entries()) {
    if (!problem) accepted++;
    const ball = batch[i];
    const verdict = problem ? `REFUSED (${problem})` : "ok";
    console.log(`${verdict} [${ball && describeBall(ball)}] ${raw.get(`${n}.${i}`)}`);
  }
}
console.log(
  `${accepted} of ${chosen.length} accepted, ${Math.round(performance.now() - started)} ms`,
);
process.exitCode = accepted < chosen.length * 0.8 ? 1 : 0;
