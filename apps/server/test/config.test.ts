import { expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";

const DATABASE_URL = "postgres://user:hunter2@localhost:5432/db";

test("applies defaults", () => {
  expect(loadConfig({ DATABASE_URL })).toMatchObject({ PORT: 3000, HOST: "127.0.0.1" });
});

test("names the bad variable without printing secret values", () => {
  expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  try {
    loadConfig({ DATABASE_URL, PORT: "abc" });
    expect.unreachable();
  } catch (error) {
    expect(String(error)).toContain("PORT");
    expect(String(error)).not.toContain("hunter2");
  }
});
