import { readdir } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "../src/db/migrate.ts";
import { createTestDb } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  testDb = await createTestDb({ migrated: false });
});
afterAll(() => testDb?.drop());

test("two instances starting together apply each migration once", async () => {
  const files = await readdir(new URL("../src/db/migrations/", import.meta.url));
  const [a, b] = await Promise.all([migrate(testDb.db), migrate(testDb.db)]);
  expect([...a, ...b]).toEqual(files.sort());
  expect(await migrate(testDb.db)).toEqual([]);
});
