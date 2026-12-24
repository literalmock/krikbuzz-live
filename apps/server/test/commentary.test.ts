import type { Ball } from "@krikbuzz/shared";
import { expect, test } from "vitest";
import { sampleMatch } from "../../../tests/ai/sample-match.ts";
import { problemWith } from "../src/commentary/fact-check.ts";
import { writeLines } from "../src/commentary/writer.ts";

const { state } = sampleMatch(1);
const players = state.teams.flatMap((team) => team.players);
const base: Ball = {
  type: "ball",
  seq: 1,
  matchId: "demo",
  run: 1,
  innings: 1,
  over: 7,
  ballInOver: 3,
  legal: true,
  battingTeam: "Mumbai Monsoons",
  striker: "Aarav Kulmi",
  nonStriker: "Devrat Solane",
  bowler: "Harish Elango",
  runs: { batter: 1, extras: 0, total: 1 },
  extraType: null,
  wicket: null,
  score: { runs: 52, wickets: 2, overs: "6.3", runRate: 8, target: null },
  ts: "",
};
const runs = (batter: number): Partial<Ball> => ({ runs: { batter, extras: 0, total: batter } });
const caught: Partial<Ball> = {
  ...runs(0),
  wicket: { kind: "caught", playerOut: "Aarav Kulmi", fielder: "Karthik Vembu" },
};
const wide: Partial<Ball> = {
  runs: { batter: 0, extras: 1, total: 1 },
  extraType: "wide",
  legal: false,
};

test.each<[string, Partial<Ball>]>([
  ["Kulmi takes a single off Elango to keep the board moving.", {}],
  ["Elango to Kulmi, and one more run takes Mumbai Monsoons to 52/2.", {}],
  ["Just 1 run for Kulmi, who is happy to hand the strike to Solane.", {}],
  ["Kulmi makes no mistake and sends Elango away for four!", runs(4)],
  ["Huge from Kulmi! That is six more, and Elango can only watch.", runs(6)],
  ["Elango gives nothing away and Kulmi cannot score.", runs(0)],
  ["Kulmi is caught by Vembu, and Elango has his man!", caught],
  ["Elango loses his way and sends down a wide to Kulmi.", wide],
])("accepts a true line: %s", (line, change) => {
  expect(problemWith(line, { ...base, ...change }, players)).toBeNull();
});

test.each<[string, string, Partial<Ball>]>([
  ["result", "Kulmi launches Elango for a magnificent six!", {}],
  ["result", "Kulmi finds the boundary off Elango with ease.", {}],
  ["result", "Kulmi scores quickly off Elango and moves on.", runs(4)],
  ["result", "Elango bowls and Kulmi is happy to wait.", wide],
  ["wicket", "Elango has him! Kulmi is out and has to walk back.", {}],
  ["wicket", "Elango strikes and Kulmi is bowled!", caught],
  ["wicket", "Solane is caught, and Elango celebrates.", caught],
  ["number", "Kulmi takes a single off Elango and moves to 34.", {}],
  ["number", "Kulmi runs three off Elango to rotate the strike.", {}],
  ["number", "A single for Kulmi takes them to 152/2 against Elango.", {}],
  ["name", "Kulmi takes a single off Elango, watched by Varekar.", {}],
  ["name", "Kulmi takes a single off Elango here in Wankhede.", {}],
  ["no player", "Kohli takes a single and keeps the board moving.", {}],
  ["invented detail", "Kulmi works a single to deep midwicket off Elango.", {}],
  ["invented detail", "A lovely cover drive from Kulmi off Elango brings a single.", {}],
  ["invented detail", "Kulmi meets a yorker from Elango and takes a single.", {}],
  ["invented detail", "The crowd loves it as Kulmi takes a single off Elango.", {}],
  ["invented detail", "Kulmi reaches his fifty with a single off Elango.", {}],
  ["format", "Kulmi takes a single off Elango <script>", {}],
  ["length", "Single.", {}],
])("refuses a line with a wrong %s: %s", (problem, line, change) => {
  expect(problemWith(line, { ...base, ...change }, players)).toBe(problem);
});

test("each line stays with its ball, whatever order the AI answers in", async () => {
  const ask = async () => ({
    lines: [
      { id: 2, text: "Kulmi takes a single off Elango to end the wait." },
      { id: 0, text: "Kulmi launches Elango for a magnificent six!" },
      { id: 9, text: "Kulmi takes a single off Elango, one more time." },
    ],
  });
  const ball = { ball: base, players };
  expect(await writeLines(ask, [ball, ball, ball])).toEqual([
    { text: null, problem: "result" },
    { text: null, problem: "missing" },
    { text: "Kulmi takes a single off Elango to end the wait.", problem: null },
  ]);
  await expect(writeLines(async () => ({ text: "Hello" }), [ball])).rejects.toThrow();
});
