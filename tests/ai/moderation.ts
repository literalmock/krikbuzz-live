/* Tries the labelled messages on the real AI. Needs GROQ_API_KEY and uses about 4 requests. */
import { createAskJson } from "../../apps/server/src/ai/ask-json.ts";
import { modelsFor } from "../../apps/server/src/ai/models.ts";
import { createModerator } from "../../apps/server/src/chat/moderator.ts";
import { loadConfig } from "../../apps/server/src/config.ts";
import { CLEAR_ABUSE, FINE, HIDDEN_ABUSE } from "./chat-messages.ts";

const config = loadConfig();
const log = { warn: (details: object, message: string) => console.warn(message, details) };
const models = modelsFor(config.MODERATION_MODELS, config);
if (models.length === 0) throw new Error("Set GROQ_API_KEY in .env first");
const moderator = createModerator(createAskJson({ models, log }), 15_000);

const cases = [
  ...FINE.map((text) => ({ text, blocked: false })),
  ...[...CLEAR_ABUSE, ...HIDDEN_ABUSE].map((text) => ({ text, blocked: true })),
];
const verdicts = await moderator.recheck(cases.map(({ text }) => text));
if (!verdicts) throw new Error("The AI is not available. Its free limit may be used up for now");
const wrong = cases.filter(({ blocked }, i) => verdicts[i] !== blocked);
for (const { text, blocked } of wrong) {
  console.log(blocked ? "LET THROUGH" : "BLOCKED WRONGLY", JSON.stringify(text));
}
console.log(`${cases.length - wrong.length} of ${cases.length} right`);
process.exitCode = wrong.length > 0 ? 1 : 0;
