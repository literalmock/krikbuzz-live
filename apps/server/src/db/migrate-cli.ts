import { loadConfig } from "../config.ts";
import { migrate } from "./migrate.ts";
import { createPool } from "./pool.ts";

const db = createPool(loadConfig().DATABASE_URL);
try {
  const applied = await migrate(db);
  console.log(applied.length > 0 ? `Applied: ${applied.join(", ")}` : "Already up to date");
} finally {
  await db.end();
}
