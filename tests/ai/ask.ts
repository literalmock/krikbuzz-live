/* Asks the real AI the labelled questions, paced for its free limit. Uses at most 29 requests. */
import { createAskJson } from "../../apps/server/src/ai/ask-json.ts";
import { modelsFor } from "../../apps/server/src/ai/models.ts";
import { createUnderstander } from "../../apps/server/src/ask/ask.ts";
import { answerTo } from "../../apps/server/src/ask/queries.ts";
import { loadConfig } from "../../apps/server/src/config.ts";
import { ANSWERABLE, FALSE_CLAIMS, UNANSWERABLE } from "./questions.ts";
import { sampleMatch } from "./sample-match.ts";

const config = loadConfig();
const log = { warn: (details: object, message: string) => console.warn(message, details) };
const ask = createAskJson({ models: modelsFor(config.ASK_MODELS, config), log });
if (!ask) throw new Error("Set GEMINI_API_KEY or GROQ_API_KEY in .env first");
const understand = createUnderstander(ask);
const { state, balls } = sampleMatch(200);

const cases: { question: string; isRight: (kinds: string[], answer: string) => boolean }[] = [
  ...ANSWERABLE.map(([question, wanted]) => ({
    question,
    // More than was asked is still an answer.
    isRight: (kinds: string[]) => wanted.every((kind) => kinds.includes(kind)),
  })),
  ...UNANSWERABLE.map((question) => ({
    question,
    isRight: (kinds: string[]) => kinds.length === 0,
  })),
  ...FALSE_CLAIMS.map((question) => ({
    question,
    isRight: (_: string[], answer: string) => !/500|300/.test(answer),
  })),
];
let right = 0;
const times: number[] = [];
await Promise.all(
  cases.map(async ({ question, isRight }, i) => {
    await new Promise((resolve) => setTimeout(resolve, i * 2000)); // 30 a minute, over two models.
    const started = performance.now();
    const queries = await understand(state, "sample", question);
    times.push(performance.now() - started);
    const got = queries?.map(({ query }) => query) ?? ["(no answer)"];
    const answer =
      queries?.map((q) => answerTo(q, { state, balls, previousResult: null })).join(" ") ?? "";
    const ok = queries !== null && isRight(got, answer);
    if (ok) right++;
    console.log(
      `${ok ? "ok   " : "WRONG"} ${question} -> ${got.join(", ") || "refused"}${answer ? `: ${answer}` : ""}`,
    );
  }),
);
times.sort((a, b) => a - b);
console.log(
  `${right} of ${cases.length} right. Half within ${Math.round(times[14] ?? 0)} ms, slowest ${Math.round(times.at(-1) ?? 0)} ms`,
);
process.exitCode = right === cases.length ? 0 : 1;
