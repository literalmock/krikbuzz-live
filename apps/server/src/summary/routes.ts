import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { lastSeq } from "../match/queries.ts";
import { matchNotFound } from "../match/routes.ts";
import { latestSummaries } from "./summaries.ts";

export function summaryRoutes(app: FastifyInstance, db: Pool) {
  app.get<{ Params: { id: string } }>("/api/matches/:id/summaries", async (request) => {
    const { id } = request.params;
    if ((await lastSeq(db, id)) === null) throw matchNotFound();
    return { summaries: await latestSummaries(db, id) };
  });
}
