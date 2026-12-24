/** What stood out in a finished innings. */
export interface InningsSummary {
  run: number;
  innings: number;
  battingTeam: string;
  /** Such as "182/4". */
  score: string;
  summary: string;
  /** Always three. */
  highlights: string[];
  /** `template` until the AI has written one. */
  source: "ai" | "template";
}
