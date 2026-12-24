import { type Ball, ballLabel, surname } from "@krikbuzz/shared";

/*
 * Checks a line written by the AI against its ball. It would rather refuse a good line than let a
 * false one through: a refused line is simply written again.
 */

/** Details that sound natural in commentary, but that our data does not hold. */
export const INVENTED = new RegExp(
  `\\b(?:${[
    "covers?|mid-?wicket|mid-?o(?:n|ff)|square leg|fine leg|third man|long-?o(?:n|ff)|point|slips?|gully",
    "fence|ropes?|stands|crowd|stadium|spectators?|fans|roars?|cheers?|pitch|turf|weather",
    "drives?|driven|drove|pull(?:s|ed)?|hook(?:s|ed)?|cuts?|sweeps?|swept|flick(?:s|ed)?|glances?",
    "slog(?:s|ged)?|edge[sd]?|nudge[sd]?|tuck(?:s|ed)?|clip(?:s|ped)?|loft(?:s|ed)?|punche[sd]",
    "yorkers?|bouncers?|full toss|googly|spin(?:s|ner|ning)?|pace|seam(?:er)?|swing(?:s|ing)?",
    "short ball|length|leg stump|off stump|middle stump|stumps|diving|dive[sd]?|keeper|umpires?",
    "fifty|half-?century|century|hundred|milestone|duck|hat-?trick|maiden|record|partnership|debut",
    "captain|first ball|gets? off the mark|in-?form|kmph|kph|mph|km\\/h",
  ].join("|")})\\b`,
  "i",
);
const WICKET =
  /\b(?:wickets?|out|dismiss\w*|depart\w*|stumped|lbw|leg before|caught|catch|castled|gone)\b|\bbowled(?! by| to| it| a)/i;
const HOW_OUT = {
  bowled: /\b(?:bowled|castled)\b/i,
  caught: /\b(?:caught|catch|catches)\b/i,
  lbw: /\b(?:lbw|leg before)\b/i,
  stumped: /\bstump(?:ed|s|ing)\b/i,
  runout: /\brun(?:s|ning)?[ -]out\b/i,
};
const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/** Returns what is wrong with the line, or null if everything in it matches the ball. */
export function problemWith(line: string, ball: Ball, players: string[]): string | null {
  const { runs, extraType, wicket, score } = ball;
  if (line.length < 15 || line.length > 220) return "length";
  if (/[\n<>{}[\]]|https?:/.test(line)) return "format";

  // Runs scored. "Six" must mean a six.
  const claims: [RegExp, boolean][] = [
    [/\b(?:six|sixer|maximum)\b/i, runs.batter === 6],
    [/\bfour\b/i, runs.batter === 4],
    [/\bboundary\b/i, runs.batter === 4 || runs.batter === 6],
    [/\bsingles?\b/i, runs.total === 1],
    [/\b(?:doubles?|couple|brace)\b/i, runs.total === 2],
    [/\b(?:dot|no runs?|scoreless|runless)\b/i, runs.total === 0],
    [/\bwide\b/i, extraType === "wide"],
    [/\bno-?ball\b/i, extraType === "noball"],
    [/\bbyes?\b/i, extraType === "bye" || extraType === "legbye"],
    [/\bleg[ -]byes?\b/i, extraType === "legbye"],
  ];
  if (claims.some(([word, isTrue]) => word.test(line) && !isTrue)) return "result";
  if (
    (runs.batter === 4 || runs.batter === 6) &&
    !/\b(?:six|four|boundary|maximum|4|6)\b/i.test(line)
  ) {
    return "result";
  }
  if (extraType === "wide" && !/\bwide\b/i.test(line)) return "result";

  // Wickets.
  if (wicket) {
    if (!line.includes(surname(wicket.playerOut)) || !HOW_OUT[wicket.kind].test(line)) {
      return "wicket";
    }
  } else if (WICKET.test(line)) return "wicket";

  const invented = wicket?.kind === "stumped" ? line.replace(/\bstumps\b/gi, "") : line;
  if (INVENTED.test(invented)) return "invented detail";

  // Numbers. Every one must be in the ball's data.
  const scored = [runs.total, runs.batter, runs.extras].map(String);
  const known = new Set([
    ...scored,
    ...[score.runs, score.wickets, ball.over, score.target ?? ""].map(String),
    ...[`${score.runs}/${score.wickets}`, `${score.runs}-${score.wickets}`],
    ...[score.overs, ballLabel(ball)],
  ]);
  const numbers = line.match(/\d+(?:[./-]\d+)*/g) ?? [];
  if (numbers.some((number) => !known.has(number))) return "number";
  for (const [, count = ""] of line.matchAll(/(\d+) (?:more )?runs?\b/g)) {
    if (!scored.includes(count) && count !== String(score.runs)) return "number";
  }
  for (const [value, word] of NUMBER_WORDS.entries()) {
    // "One" is also an ordinary word, and four and six were checked above.
    if (["one", "four", "six"].includes(word) || !new RegExp(`\\b${word}\\b`, "i").test(line))
      continue;
    if (!scored.includes(String(value))) return "number";
  }

  // Names. Only people on this ball, and nobody from outside the match.
  const involved = [ball.striker, ball.nonStriker, ball.bowler, wicket?.playerOut, wicket?.fielder];
  const allowed = new Set(
    [...involved, ball.battingTeam].flatMap((name) => name?.split(" ") ?? []),
  );
  const words = line.match(/[\p{L}]+/gu) ?? [];
  const others = new Set(players.flatMap((name) => name.split(" ")));
  if (words.some((word) => others.has(word) && !allowed.has(word))) return "name";
  // A capital letter inside a sentence marks a name.
  const inside = [...line.matchAll(/(?<=[\p{L}\p{N},;:'’–—-]\s?)\p{Lu}\p{Ll}+/gu)].map(
    ([word]) => word,
  );
  if (inside.some((word) => !allowed.has(word))) return "name";
  if (![ball.striker, ball.bowler].some((name) => line.includes(surname(name)))) return "no player";
  return null;
}
