import { createAskJson } from "./ai/ask-json.ts";
import { modelsFor } from "./ai/models.ts";
import { buildApp } from "./app.ts";
import { createAsker } from "./ask/ask.ts";
import { createFan, ensureAdmin } from "./auth/users.ts";
import { createModerator } from "./chat/moderator.ts";
import { startRechecker } from "./chat/rechecker.ts";
import { startCommentary } from "./commentary/worker.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { createSettler } from "./predictions/settler.ts";
import { alertWicket, createSender } from "./push/wicket-alerts.ts";
import { Hub } from "./realtime/hub.ts";
import { createLink } from "./realtime/link.ts";
import { startSimulator } from "./simulator/runner.ts";
import { endsInnings } from "./summary/summaries.ts";
import { announceSummary } from "./summary/writer.ts";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);
const hub = new Hub(db);
const link = createLink({
  hub,
  redisUrl: config.REDIS_URL,
  scope: new URL(config.DATABASE_URL).pathname.slice(1),
  log: {
    info: (message) => app.log.info(message),
    warn: (details, message) => app.log.warn(details, message),
  },
});
const aiFrom = (names: string[]) =>
  createAskJson({
    models: modelsFor(names, config),
    log: { warn: (details, message) => app.log.warn(details, message) },
  });
const moderationAi = aiFrom(config.MODERATION_MODELS);
const commentaryAi = aiFrom(config.COMMENTARY_MODELS);
const moderator = createModerator(moderationAi);
const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = config;
const sendPush =
  publicKey && privateKey
    ? createSender({ subject: config.VAPID_SUBJECT, publicKey, privateKey })
    : null;
const app = buildApp({
  db,
  authSecret: config.AUTH_SECRET,
  hub,
  link,
  moderator,
  asker: createAsker(db, aiFrom(config.ASK_MODELS)),
  pushKey: publicKey,
  trustProxy: config.TRUST_PROXY,
  logLevel: config.LOG_LEVEL,
});
db.on("error", (error) => app.log.error(error, "Idle database connection failed"));
const { publish } = link;
const settle = createSettler({ db, log: app.log, publish });
let stopSimulator = async () => {};
let stopRechecker = async () => {};
let stopCommentary = async () => {};
app.addHook("onClose", async () => {
  await Promise.all([stopSimulator(), stopRechecker(), stopCommentary()]);
  await link.close();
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
  if (config.DEMO_FAN_EMAIL && config.DEMO_FAN_PASSWORD) {
    // Does nothing if the account exists.
    await createFan(db, {
      email: config.DEMO_FAN_EMAIL,
      password: config.DEMO_FAN_PASSWORD,
      name: "Demo Fan",
    });
  }
  await app.listen({ host: config.HOST, port: config.PORT });
  if (moderationAi) stopRechecker = startRechecker({ db, moderator, publish, log: app.log });
  else app.log.warn("GROQ_API_KEY is not set, so only the word filter checks chat");
  if (commentaryAi)
    stopCommentary = startCommentary({ db, ask: commentaryAi, publish, log: app.log });
  else app.log.warn("GEMINI_API_KEY is not set, so commentary stays plain");
  if (!sendPush) app.log.warn("VAPID keys are not set, so wicket alerts are off");
  stopSimulator = startSimulator({
    db,
    log: app.log,
    onBall: (ball) => {
      link.publishBall(ball);
      void settle(ball.matchId);
      if (sendPush) {
        alertWicket({ db, send: sendPush, log: app.log }, ball).catch((error) =>
          app.log.error(error),
        );
      }
      if (endsInnings(ball)) {
        announceSummary(db, ball.matchId, publish).catch((error) => app.log.error(error));
      }
    },
  });
} catch (error) {
  app.log.fatal(error);
  process.exitCode = 1;
  await app.close();
}
