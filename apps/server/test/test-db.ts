import { randomUUID } from "node:crypto";
import { migrate } from "../src/db/migrate.ts";
import { createPool } from "../src/db/pool.ts";

export const TEST_SECRET = "a-secret-used-only-by-the-tests-0123456789";

const adminUrl = process.env.DATABASE_URL ?? "postgres://krikbuzz:krikbuzz@127.0.0.1:5432/krikbuzz";

/** A throwaway database, so tests never touch development data. */
export async function createTestDb({ migrated = true } = {}) {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const admin = createPool(adminUrl);
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = createPool(url.href);
  if (migrated) await migrate(db);
  return {
    db,
    url: url.href,
    async drop() {
      await db.end();
      await admin.query(`DROP DATABASE ${name}`);
      await admin.end();
    },
  };
}
