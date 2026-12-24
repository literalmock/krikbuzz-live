/* Has the real AI summarise six innings from three sample matches. Needs GEMINI_API_KEY. */
import { createAskJson } from "../../apps/server/src/ai/ask-json.ts";
import { modelsFor } from "../../apps/server/src/ai/models.ts";
import { loadConfig } from "../../apps/server/src/config.ts";
import { type Written, writeAbout } from "../../apps/server/src/summary/writer.ts";
import { sampleMatch } from "./sample-match.ts";

const config = loadConfig();
const log = { warn: (details: object, message: string) => console.warn(message, details) };
const ask = createAskJson({ models: modelsFor(config.COMMENTARY_MODELS, config), log });
if (!ask) throw new Error("Set GEMINI_API_KEY in .env first");

let accepted = 0;
let firstTry = 0;
for (const seed of [7, 8, 9]) {
  const { state, balls } = sampleMatch(undefined, seed);
  for (const innings of [1, 2] as const) {
    const mine = balls.filter((ball) => ball.innings === innings);
    const data = { state, balls: mine, previousResult: null };
    const started = performance.now();
    let result: Written = { problem: "not asked" };
    let tries = 0;
    while ("problem" in result && tries < 3) {
      tries++;
      result = await writeAbout(ask, data, innings).catch(() => ({ problem: "no answer" }));
      if ("problem" in result) console.log("Refused:", result.problem);
    }
    const ms = Math.round(performance.now() - started);
    if (!("problem" in result)) accepted++;
    if (!("problem" in result) && tries === 1) firstTry++;
    console.log(`\nMatch ${seed}, innings ${innings}, ${ms} ms, ${tries} tries`, result);
  }
}
console.log(
  `\n${accepted} of 6 written within three tries, ${firstTry} on the first. The app allows five.`,
);
process.exitCode = accepted >= 5 ? 0 : 1;
