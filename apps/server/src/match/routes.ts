import { Readable } from "node:stream";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { HttpError } from "../http-error.ts";
import { ballPages, getMatch, lastSeq, listMatches } from "./queries.ts";

const sinceSchema = z.object({
  since: z.string().regex(/^\d+$/).transform(Number).refine(Number.isSafeInteger).default(0),
});

const notFound = () => new HttpError(404, "MATCH_NOT_FOUND", "Match not found");

async function* ballsJson(pages: AsyncGenerator<string[]>) {
  yield '{"balls":[';
  let separator = "";
  for await (const page of pages) {
    yield separator + page.join(",");
    separator = ",";
  }
  yield "]}";
}

export function matchRoutes(app: FastifyInstance, db: Pool) {
  app.get("/api/matches", async () => ({ matches: await listMatches(db) }));

  app.get<{ Params: { id: string } }>("/api/matches/:id", async (request) => {
    const match = await getMatch(db, request.params.id);
    if (!match) throw notFound();
    return { match };
  });

  app.get<{ Params: { id: string } }>("/api/matches/:id/balls", async (request, reply) => {
    const query = sinceSchema.safeParse(request.query);
    if (!query.success) {
      throw new HttpError(400, "INVALID_SINCE", "since must be a whole number, 0 or more");
    }
    const { id } = request.params;
    const until = await lastSeq(db, id);
    if (until === null) throw notFound();
    const pages = ballPages(db, id, query.data.since, until);
    return reply.type("application/json; charset=utf-8").send(Readable.from(ballsJson(pages)));
  });
}
