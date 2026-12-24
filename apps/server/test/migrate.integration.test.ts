import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "../src/db/migrate.ts";
import { createPool } from "../src/db/pool.ts";

const adminUrl = process.env.DATABASE_URL ?? "postgres://krikbuzz:krikbuzz@127.0.0.1:5432/krikbuzz";
// A throwaway database, so tests never touch development data.
const name = `test_${randomUUID().replaceAll("-", "")}`;
const testUrl = new URL(adminUrl);
testUrl.pathname = `/${name}`;

const admin = createPool(adminUrl);
let db: ReturnType<typeof createPool>;

beforeAll(async () => {
  await admin.query(`CREATE DATABASE ${name}`);
  db = createPool(testUrl.href);
});

afterAll(async () => {
  await db?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.end();
});

test("two instances starting together apply each migration once", async () => {
  const [a, b] = await Promise.all([migrate(db), migrate(db)]);
  expect([...a, ...b]).toEqual(["001_matches.sql"]);
  expect(await migrate(db)).toEqual([]);
  const { rows } = await db.query("SELECT count(*)::int AS n FROM matches");
  expect(rows[0].n).toBe(0);
});
