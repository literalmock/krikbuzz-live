import { createGroq } from "./ai/groq.ts";
import { buildApp } from "./app.ts";
import { ensureAdmin } from "./auth/users.ts";
import { createModerator } from "./chat/moderator.ts";
import { startRechecker } from "./chat/rechecker.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { createSettler } from "./predictions/settler.ts";
import { Hub } from "./realtime/hub.ts";
import { startSimulator } from "./simulator/runner.ts";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
const hub = new Hub(db);
const askGroq = config.GROQ_API_KEY
  ? createGroq({
      apiKey: config.GROQ_API_KEY,
      models: config.MODERATION_MODELS,
      log: { warn: (details, message) => app.log.warn(details, message) },
    })
  : null;
const moderator = createModerator(askGroq);
const app = buildApp({
  db,
  authSecret: config.AUTH_SECRET,
  hub,
  moderator,
  logLevel: config.LOG_LEVEL,
});
db.on("error", (error) => app.log.error(error, "Idle database connection failed"));
const publish = (matchId: string, message: object) => hub.publish(matchId, message);
const settle = createSettler({ db, log: app.log, publish });
let stopSimulator = async () => {};
let stopRechecker = async () => {};
app.addHook("onClose", async () => {
  await Promise.all([stopSimulator(), stopRechecker()]);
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
  if (askGroq) stopRechecker = startRechecker({ db, moderator, publish, log: app.log });
  else app.log.warn("GROQ_API_KEY is not set, so only the word filter checks chat");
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
