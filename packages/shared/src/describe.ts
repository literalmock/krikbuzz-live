import type { Ball } from "./match.ts";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Aarav Kulmi" is "Kulmi". No two players share a surname. */
export const surname = (player: string) => player.slice(player.lastIndexOf(" ") + 1);

/** Cricket's name for a delivery, such as "6.3". */
export const ballLabel = (ball: Ball) => `${ball.over - 1}.${ball.ballInOver}`;

const DISMISSAL = {
  bowled: "bowled",
  caught: "caught",
  lbw: "lbw",
  stumped: "stumped",
  runout: "run out",
};

/** What happened, in plain words. States only what the ball's data says. */
export function describe(ball: Ball): string {
  const { runs, extraType, wicket } = ball;
  if (wicket) {
    const how = DISMISSAL[wicket.kind];
    const by = wicket.fielder ? ` by ${wicket.fielder}` : "";
    const scored = runs.total > 0 ? ` ${plural(runs.total, "run")} completed.` : "";
    return `Out! ${wicket.playerOut} ${how}${by}.${scored}`;
  }
  switch (extraType) {
    case "wide":
      return runs.total === 1 ? "Wide" : `Wide, ${runs.total} runs`;
    case "noball":
      return runs.batter > 0 ? `No-ball, and ${runs.batter} off the bat` : "No-ball";
    case "bye":
      return plural(runs.extras, "bye");
    case "legbye":
      return plural(runs.extras, "leg bye");
  }
  if (runs.batter === 6) return "Six";
  if (runs.batter === 4) return "Four";
  return runs.batter === 0 ? "No run" : plural(runs.batter, "run");
}
