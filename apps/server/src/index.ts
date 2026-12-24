import { buildApp } from "./app.ts";
import { ensureAdmin } from "./auth/users.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { createSettler } from "./predictions/settler.ts";
import { Hub } from "./realtime/hub.ts";
import { startSimulator } from "./simulator/runner.ts";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
const hub = new Hub(db);
const app = buildApp({ db, authSecret: config.AUTH_SECRET, hub, logLevel: config.LOG_LEVEL });
db.on("error", (error) => app.log.error(error, "Idle database connection failed"));
const settle = createSettler({
  db,
  log: app.log,
  publish: (matchId, message) => hub.publish(matchId, message),
});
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
  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) {
    await ensureAdmin(db, config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  }
  await app.listen({ host: config.HOST, port: config.PORT });
  stopSimulator = startSimulator({
    db,
    log: app.log,
    onBall: (ball) => {
      hub.publishBall(ball);
      void settle(ball.matchId);
    },
  });
} catch (error) {
  app.log.fatal(error);
  process.exitCode = 1;
  await app.close();
}
