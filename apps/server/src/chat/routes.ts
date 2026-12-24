import { MAX_CHAT_LENGTH } from "@krikbuzz/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Guard } from "../auth/guard.ts";
import { HttpError, parseBody, rateLimited } from "../http-error.ts";
import { matchNotFound } from "../match/routes.ts";
import type { CreateLimiter } from "../rate-limit.ts";
import { latestMessages, saveMessage } from "./chat.ts";
import type { Moderator } from "./moderator.ts";

const schema = z.object({
  text: z
    .string()
    // Control characters, and ones that reverse the direction of the text around them.
    .transform((text) => text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim())
    .pipe(
      z
        .string()
        .max(MAX_CHAT_LENGTH)
        .regex(/[\p{L}\p{N}\p{P}\p{S}]/u, "Write a message first"),
    ),
});

type MatchRoute = { Params: { id: string } };

interface Options {
  db: Pool;
  guard: Guard;
  moderator: Moderator;
  /** Sends a message to everyone watching a match. */
  publish: (matchId: string, message: object) => void;
  createLimiter: CreateLimiter;
}

export function chatRoutes(app: FastifyInstance, options: Options) {
  const { db, guard, moderator, publish, createLimiter } = options;
  const perFan = createLimiter("chat", 5, 10_000);

  app.post<MatchRoute>(
    "/api/matches/:id/chat",
    { onRequest: guard.loggedIn },
    async (request, reply) => {
      const { id: matchId } = request.params;
      const { id: userId } = guard.userOf(request);
      const { text } = parseBody(schema, request.body);
      // Before the AI is asked, so that nobody can use up its allowance.
      const wait = await perFan.attempt(userId);
      if (wait > 0) throw rateLimited(wait);
      const match = await db.query("SELECT 1 FROM matches WHERE id = $1", [matchId]);
      if (match.rowCount === 0) throw matchNotFound();

      const { blocked, by } = await moderator.check(text);
      if (blocked) {
        throw new HttpError(422, "MESSAGE_BLOCKED", "This message breaks the chat rules");
      }
      const message = await saveMessage(db, { matchId, userId, text, by });
      publish(matchId, { type: "chat", ...message });
      return reply.status(201).send({ message });
    },
  );

  app.get<MatchRoute>("/api/matches/:id/chat", async (request) => {
    const messages = await latestMessages(db, request.params.id);
    if (!messages) throw matchNotFound();
    return { messages };
  });
}
