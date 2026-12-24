import { expect, test } from "vitest";
import { spoken } from "./voice.ts";

test("scores are read out the way cricket says them", () => {
  expect(spoken("Chennai Comets are 88/3 after 11.4 overs, chasing 183/10.")).toBe(
    "Chennai Comets are 88 for 3 after 11.4 overs, chasing 183 for 10.",
  );
});
