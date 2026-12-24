import { expect, test } from "vitest";
import { bucketForRuns } from "./buckets.ts";

test.each([
  [0, "0-5"],
  [5, "0-5"],
  [6, "6-10"],
  [10, "6-10"],
  [11, "11+"],
  [36, "11+"],
])("%i runs falls in %s", (runs, bucket) => {
  expect(bucketForRuns(runs)).toBe(bucket);
});

test.each([-1, 2.5, Number.NaN])("rejects %s", (runs) => {
  expect(() => bucketForRuns(runs)).toThrow(RangeError);
});
