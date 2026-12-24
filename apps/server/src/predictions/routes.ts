import { BUCKETS, OVERS_PER_INNINGS } from "@krikbuzz/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Guard } from "../auth/guard.ts";
import { HttpError, parseBody, rateLimited } from "../http-error.ts";
import { matchNotFound } from "../match/routes.ts";
import type { CreateLimiter } from "../rate-limit.ts";
import { leaderboard, predict, predictionsOf, type Refusal } from "./predictions.ts";

const schema = z.object({
  innings: z.int().min(1).max(2),
  over: z.int().min(1).max(OVERS_PER_INNINGS),
  bucket: z.enum(BUCKETS),
  run: z.int().min(1).optional(),
});

const REFUSALS: Record<Refusal, () => HttpError> = {
  "no-match": matchNotFound,
  "too-early": () => new HttpError(400, "INVALID_INPUT", "run: only this match or the next one"),
  locked: () => new HttpError(409, "PREDICTION_LOCKED", "This over has already started"),
  duplicate: () => new HttpError(409, "ALREADY_PREDICTED", "You have already predicted this over"),
};

type MatchRoute = { Params: { id: string } };

export function predictionRoutes(
  app: FastifyInstance,
  db: Pool,
  guard: Guard,
  createLimiter: CreateLimiter,
) {
  const perFan = createLimiter("predict", 60, 60_000);

  app.post<MatchRoute>(
    "/api/matches/:id/predictions",
    { onRequest: guard.loggedIn },
    async (request, reply) => {
      const { id: userId } = guard.userOf(request);
      const wait = await perFan.attempt(userId);
      if (wait > 0) throw rateLimited(wait);
      const body = parseBody(schema, request.body);
      const outcome = await predict(db, request.params.id, userId, body);
      if (typeof outcome === "string") throw REFUSALS[outcome]();
      return reply.status(201).send({ prediction: outcome });
    },
  );

  app.get<MatchRoute>(
    "/api/matches/:id/predictions/me",
    { onRequest: guard.loggedIn },
    async (request) => ({
      predictions: await predictionsOf(db, request.params.id, guard.userOf(request).id),
    }),
  );

  app.get<MatchRoute>("/api/matches/:id/leaderboard", async (request) => {
    const board = await leaderboard(db, request.params.id);
    if (!board) throw matchNotFound();
    return board;
  });
}
