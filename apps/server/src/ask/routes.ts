import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Guard } from "../auth/guard.ts";
import { parseBody, rateLimited } from "../http-error.ts";
import { matchNotFound } from "../match/routes.ts";
import { RateLimiter } from "../rate-limit.ts";
import type { Asker } from "./ask.ts";

const schema = z.object({ question: z.string().trim().min(1).max(300) });

export function askRoutes(app: FastifyInstance, guard: Guard, asker: Asker) {
  const perFan = new RateLimiter(10, 60_000);

  app.post<{ Params: { id: string } }>(
    "/api/matches/:id/ask",
    { onRequest: guard.loggedIn },
    async (request) => {
      const { question } = parseBody(schema, request.body);
      const wait = perFan.attempt(guard.userOf(request).id);
      if (wait > 0) throw rateLimited(wait);
      const answer = await asker.answer(request.params.id, question);
      if (answer === null) throw matchNotFound();
      return { answer };
    },
  );
}
