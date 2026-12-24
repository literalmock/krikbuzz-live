import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Guard } from "../auth/guard.ts";
import { parseBody, rateLimited } from "../http-error.ts";
import { matchNotFound } from "../match/routes.ts";
import type { CreateLimiter } from "../rate-limit.ts";
import type { Asker } from "./ask.ts";

const schema = z.object({
  question: z.string().trim().min(1).max(300),
  /** What was asked and answered just before, oldest first, so that follow-ups make sense. */
  history: z
    .array(z.object({ question: z.string().max(300), answer: z.string().max(2000) }))
    .max(5)
    .optional(),
});

export function askRoutes(
  app: FastifyInstance,
  guard: Guard,
  asker: Asker,
  createLimiter: CreateLimiter,
) {
  const perFan = createLimiter("ask", 10, 60_000);

  app.post<{ Params: { id: string } }>(
    "/api/matches/:id/ask",
    { onRequest: guard.loggedIn },
    async (request) => {
      const { question, history } = parseBody(schema, request.body);
      const wait = await perFan.attempt(guard.userOf(request).id);
      if (wait > 0) throw rateLimited(wait);
      const answer = await asker.answer(request.params.id, question, history);
      if (answer === null) throw matchNotFound();
      return { answer };
    },
  );
}
