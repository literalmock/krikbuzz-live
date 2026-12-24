export const BUCKETS = ["0-5", "6-10", "11+"] as const;
export type Bucket = (typeof BUCKETS)[number];

/** The bucket for the total runs in an over, extras included. */
export function bucketForRuns(runs: number): Bucket {
  if (!Number.isInteger(runs) || runs < 0) throw new RangeError(`Invalid over total: ${runs}`);
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}
