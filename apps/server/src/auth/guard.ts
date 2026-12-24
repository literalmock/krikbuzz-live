import type { User } from "@krikbuzz/shared";
import type { FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { HttpError } from "../http-error.ts";
import { createTokens } from "./tokens.ts";
import { findUser } from "./users.ts";

export type Guard = ReturnType<typeof createGuard>;

/**
 * Protects routes. Use as an `onRequest` hook, which runs before the body is read, then call
 * `userOf(request)` in the handler.
 */
export function createGuard(db: Pool, secret: string) {
  const tokens = createTokens(secret);
  const users = new WeakMap<FastifyRequest, User>();

  async function loggedIn(request: FastifyRequest): Promise<void> {
    const token = /^Bearer +(\S+)$/i.exec(request.headers.authorization ?? "")?.[1];
    const id = token ? await tokens.verify(token) : null;
    // Read every time, so a changed role or deleted account takes effect at once.
    const user = id ? await findUser(db, id) : null;
    if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Log in to do this");
    users.set(request, user);
  }

  async function admin(request: FastifyRequest): Promise<void> {
    await loggedIn(request);
    if (userOf(request).role !== "admin") {
      throw new HttpError(403, "FORBIDDEN", "Only an admin can do this");
    }
  }

  function userOf(request: FastifyRequest): User {
    const user = users.get(request);
    if (!user) throw new Error("This route is missing its guard");
    return user;
  }

  return { loggedIn, admin, userOf, issueToken: tokens.issue };
}
