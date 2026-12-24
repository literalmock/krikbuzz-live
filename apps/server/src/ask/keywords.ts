import type { MatchState } from "@krikbuzz/shared";
import type { Query } from "./queries.ts";

/** Words that can surround a question without changing its meaning. */
const FILLER = new Set(
  `a an the is are was were who whos what whats which when how many much has have had did do does of in
   on at to for by so far now right currently current this match game innings team tell me show
   please can you i know be been get got they their it there up made make most highest best`.split(
    /\s+/,
  ),
);

const RULES: [RegExp, Query["query"]][] = [
  [/\b(?:expensive|biggest) over\b|\bmost runs in (?:a|an|the|one) over\b/, "best_over"],
  [
    /\b(?:top|highest|best|most|leading) (?:run )?(?:scorer|runs|batter|batsman|score)\b/,
    "top_scorer",
  ],
  [/\b(?:top|best|leading) (?:bowler|bowling|wicket taker)\b|\bmost wickets\b/, "top_bowler"],
  [/\b(?:last|latest|previous|recent) wicket\b/, "last_wicket"],
  [/\b(?:last|latest|previous) ball\b/, "last_ball"],
  [/\bextras?\b/, "extras"],
  [/\b(?:target|need|needed|required|chase|chasing)\b/, "chase"],
  [/\brun ?rate\b/, "run_rate"],
  [/\b(?:boundaries|fours|sixes)\b/, "boundaries"],
  [/\bpartnership\b/, "partnership"],
  [/\b(?:won|winner|result|win)\b/, "result"],
  [/\b(?:batting|crease|bowling)\b/, "at_crease"],
  [/\bscore\b/, "score"],
];
const TOPIC = new Set(
  `top highest best most leading run runs scorer batter batsman score bowler bowling wicket wickets
   taker last latest previous recent ball expensive biggest over rate extra extras target need needed
   required chase chasing boundaries fours sixes partnership won winner result batting crease
   happened out bowled scored bowl`.split(/\s+/),
);

/**
 * Understands the common questions without the AI. Every word has to be a known one: "top scorer in
 * the 2011 World Cup" must not be answered with this match's top scorer. "And" is not known, since
 * it can join two questions.
 */
export function queryFromKeywords(question: string, state: MatchState): Query | null {
  const text = question
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const words = text.split(" ");
  const names = state.teams.flatMap((team) => team.players);
  const named = names.filter((name) => {
    const surname = name.toLowerCase().split(" ").at(-1) ?? "";
    return words.includes(surname);
  });
  const over = /\bover (\d{1,2})\b/.exec(text)?.[1];
  const nameWords = new Set(named.flatMap((name) => name.toLowerCase().split(" ")));
  const known = (word: string) =>
    FILLER.has(word) || TOPIC.has(word) || nameWords.has(word) || word === over;
  if (!words.every(known) || named.length > 1) return null;
  if (/\b(?:last|latest|previous|recent) (?:match|game)\b/.test(text)) return null;

  const [player] = named;
  if (player) {
    const bowling = /\b(?:bowl|bowler|bowling|bowled|wickets?)\b/.test(text);
    return { query: bowling ? "bowler" : "batter", player };
  }
  // More was asked than what happened, so an over's summary could miss the point.
  if (over && /\bscorer|\bmost\b|\bbest\b/.test(text)) return null;
  if (over) return { query: "over", over: Number(over) };
  const query = RULES.find(([pattern]) => pattern.test(text))?.[1];
  return query ? ({ query } as Query) : null;
}
