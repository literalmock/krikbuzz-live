import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { startSimulator } from "./simulator/runner.ts";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
const app = buildApp({ db, logLevel: config.LOG_LEVEL });
db.on("error", (error) => app.log.error(error, "Idle database connection failed"));
let stopSimulator = async () => {};
app.addHook("onClose", async () => {
  await stopSimulator();
  await db.end();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}

try {
  const applied = await migrate(db);
  if (applied.length > 0) app.log.info({ applied }, "Migrations applied");
  await app.listen({ host: config.HOST, port: config.PORT });
  stopSimulator = startSimulator({ db, log: app.log });
} catch (error) {
  app.log.fatal(error);
  process.exitCode = 1;
  await app.close();
}
