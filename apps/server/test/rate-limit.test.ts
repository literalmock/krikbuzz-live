import { expect, test } from "vitest";
import { RateLimiter } from "../src/rate-limit.ts";

test("allows the limit in any window, per key, then says how long to wait", () => {
  let now = 0;
  const limiter = new RateLimiter(5, 10_000, () => now);
  for (let i = 0; i < 5; i++) {
    expect(limiter.attempt("a")).toBe(0);
    now += 1000;
  }
  expect(limiter.attempt("a")).toBe(5);
  expect(limiter.attempt("b")).toBe(0);
  now = 9999;
  expect(limiter.attempt("a")).toBe(1);
  now = 10_000; // Only the first attempt has aged out.
  expect(limiter.attempt("a")).toBe(0);
  expect(limiter.attempt("a")).toBe(1);
  limiter.reset("a");
  expect(limiter.attempt("a")).toBe(0);
});
