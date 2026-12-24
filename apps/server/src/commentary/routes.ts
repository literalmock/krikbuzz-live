import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { HttpError } from "../http-error.ts";
import { lastSeq } from "../match/queries.ts";
import { matchNotFound } from "../match/routes.ts";
import { sinceParam } from "../match/since.ts";

const query = z.object({ since: sinceParam.default(0) });
/** More than two innings of balls. */
const LATEST = 500;

export function commentaryRoutes(app: FastifyInstance, db: Pool) {
  app.get<{ Params: { id: string } }>("/api/matches/:id/commentary", async (request) => {
    const parsed = query.safeParse(request.query);
    if (!parsed.success) {
      throw new HttpError(400, "INVALID_SINCE", "since must be a whole number, 0 or more");
    }
    const { id } = request.params;
    if ((await lastSeq(db, id)) === null) throw matchNotFound();
    const { rows } = await db.query<{ seq: string; body: string; source: string }>(
      `SELECT seq, body, source FROM commentary
       WHERE match_id = $1 AND seq > $2 ORDER BY seq DESC LIMIT ${LATEST}`,
      [id, parsed.data.since],
    );
    return {
      commentary: rows
        .reverse()
        .map(({ seq, body, source }) => ({ seq: Number(seq), text: body, source })),
    };
  });
}
