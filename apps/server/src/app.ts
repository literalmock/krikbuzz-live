import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { ApiError } from "@krikbuzz/shared";
import Fastify, { type FastifyError } from "fastify";
import type { Pool } from "pg";
import { type Asker, createAsker } from "./ask/ask.ts";
import { askRoutes } from "./ask/routes.ts";
import { createGuard } from "./auth/guard.ts";
import { authRoutes } from "./auth/routes.ts";
import { createModerator, type Moderator } from "./chat/moderator.ts";
import { chatRoutes } from "./chat/routes.ts";
import { commentaryRoutes } from "./commentary/routes.ts";
import { HttpError } from "./http-error.ts";
import { matchRoutes } from "./match/routes.ts";
import { predictionRoutes } from "./predictions/routes.ts";
import { pushRoutes } from "./push/routes.ts";
import { inMemory } from "./rate-limit.ts";
import type { Hub } from "./realtime/hub.ts";
import type { Link } from "./realtime/link.ts";
import { attachWebSocket } from "./realtime/socket.ts";
import { simulatorRoutes } from "./simulator/routes.ts";
import { summaryRoutes } from "./summary/routes.ts";

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

interface AppOptions {
  db: Pool;
  /** Signs login tokens. */
  authSecret: string;
  /** Without a hub, the app serves HTTP only. */
  hub?: Hub;
  /** Sends to fans of every instance. Without one, only to those of the hub. */
  link?: Pick<Link, "publish" | "limiter">;
  /** Without one, only the word filter checks chat. */
  moderator?: Moderator;
  /** Without one, Ask understands only common questions. */
  asker?: Asker;
  /** Lets browsers subscribe to wicket alerts. Without it, alerts are off. */
  pushKey?: string | undefined;
  /** Believe the address that the nearest proxy reports. */
  trustProxy?: boolean | undefined;
  logLevel?: string;
}

export function buildApp(options: AppOptions) {
  const {
    db,
    authSecret,
    hub,
    link,
    moderator = createModerator(null),
    logLevel = "silent",
  } = options;
  const app = Fastify({
    logger: { level: logLevel },
    // Only the nearest proxy. Anything further back in the header may have been made up by a fan.
    trustProxy: options.trustProxy ? (_address, hop) => hop === 0 : false,
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    const body: ApiError =
      status >= 500
        ? { error: { code: "INTERNAL", message: "Something went wrong" } }
        : { error: { code: error.code ?? "BAD_REQUEST", message: error.message } };
    if (error instanceof HttpError) reply.headers(error.headers);
    return reply.status(status).send(body);
  });

  app.setNotFoundHandler((_request, reply) =>
    reply
      .status(404)
      .send({ error: { code: "NOT_FOUND", message: "Not found" } } satisfies ApiError),
  );

  // Some clients label an empty body as JSON. Treat it as no body, not as a mistake.
  const parseJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser<string>(
    "application/json",
    { parseAs: "string" },
    (request, body, done) => {
      if (body === "") done(null, undefined);
      else parseJson(request, body, done);
    },
  );

  // Liveness: the exact response is part of the required contract.
  app.get("/api/health", () => ({ status: "ok" }));

  // Readiness: can this instance reach its database?
  app.get("/api/ready", async (request, reply) => {
    try {
      await db.query("SELECT 1");
      return { status: "ok" };
    } catch (error) {
      request.log.error(error);
      return reply.status(503).send({
        error: { code: "DATABASE_UNAVAILABLE", message: "Database unavailable" },
      } satisfies ApiError);
    }
  });

  const createLimiter = link?.limiter ?? inMemory;
  const guard = createGuard(db, authSecret);
  authRoutes(app, db, guard, createLimiter);
  matchRoutes(app, db);
  predictionRoutes(app, db, guard, createLimiter);
  chatRoutes(app, {
    db,
    guard,
    moderator,
    publish: (matchId, message) => (link ?? hub)?.publish(matchId, message),
    createLimiter,
  });
  commentaryRoutes(app, db);
  summaryRoutes(app, db);
  askRoutes(app, guard, options.asker ?? createAsker(db, null), createLimiter);
  pushRoutes(app, db, options.pushKey ?? null, createLimiter);
  simulatorRoutes(app, db, guard);
  if (hub) attachWebSocket(app, hub);

  // One origin for web and API once the web app is built. In development, Vite serves the web app.
  if (existsSync(webDist)) app.register(fastifyStatic, { root: webDist });

  return app;
}
