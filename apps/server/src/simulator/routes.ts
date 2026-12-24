import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Guard } from "../auth/guard.ts";
import { HttpError } from "../http-error.ts";
import { DEMO_MATCH_ID } from "./runner.ts";

/**
 * Admin control of the simulator. The demo always plays and restarts itself after a failure, so
 * this reports whether balls are flowing and never stops them.
 */
export function simulatorRoutes(app: FastifyInstance, db: Pool, guard: Guard) {
  app.post<{ Params: { id: string } }>(
    "/api/matches/:id/simulate",
    { onRequest: guard.admin },
    async (request) => {
      const { id } = request.params;
      if (id !== DEMO_MATCH_ID) throw new HttpError(404, "MATCH_NOT_FOUND", "Match not found");
      const { rows } = await db.query<{ seq: string; recent: boolean }>(
        `SELECT seq, created_at > now() - interval '5 seconds' AS recent
         FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
        [id],
      );
      const last = rows[0];
      return {
        matchId: id,
        status: last?.recent ? "running" : "starting",
        seq: Number(last?.seq ?? 0),
      };
    },
  );
}
