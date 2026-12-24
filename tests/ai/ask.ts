/* Asks the real AI the labelled questions, paced for its free limit. Uses about 25 requests. */
import { createAskJson } from "../../apps/server/src/ai/ask-json.ts";
import { modelsFor } from "../../apps/server/src/ai/models.ts";
import { answerFrom, REFUSALS } from "../../apps/server/src/ask/ask.ts";
import { loadConfig } from "../../apps/server/src/config.ts";
import { casesFor } from "./questions.ts";
import { sampleMatch } from "./sample-match.ts";

const config = loadConfig();
const log = { warn: (details: object, message: string) => console.warn(message, details) };
const ask = createAskJson({ models: modelsFor(config.ASK_MODELS, config), log });
if (!ask) throw new Error("Set GEMINI_API_KEY or GROQ_API_KEY in .env first");
const data = { ...sampleMatch(200), previousResult: null };
// "npm run test:ask -- batsman" tries only the questions with that word.
const wanted = process.argv[2] ?? "";
const cases = casesFor(data).filter(({ question }) => question.includes(wanted));

let right = 0;
const times: number[] = [];
await Promise.all(
  cases.map(async ({ question, history, says = [], never = [], refuses }, i) => {
    await new Promise((resolve) => setTimeout(resolve, i * 3500));
    const started = performance.now();
    const answer = await answerFrom(data, ask, question, history);
    times.push(performance.now() - started);
    const refused = Object.entries(REFUSALS).find(([, text]) => text === answer)?.[0];
    const ok = refuses
      ? refuses.some((reason) => reason === refused)
      : says.every((part) => answer.includes(part)) && !never.some((part) => answer.includes(part));
    if (ok) right++;
    console.log(`${ok ? "ok   " : "WRONG"} ${question} -> ${refused ? `[${refused}]` : answer}`);
  }),
);
times.sort((a, b) => a - b);
const half = Math.round(times[times.length >> 1] ?? 0);
console.log(
  `${right} of ${cases.length} right. Half within ${half} ms, slowest ${Math.round(times.at(-1) ?? 0)} ms`,
);
process.exitCode = right === cases.length ? 0 : 1;
