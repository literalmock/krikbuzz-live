import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { HttpError, parseBody, rateLimited } from "../http-error.ts";
import type { CreateLimiter } from "../rate-limit.ts";
import type { Guard } from "./guard.ts";
import { checkLogin, createFan } from "./users.ts";

const MINUTE = 60_000;

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const passwordSchema = z.string().min(8).max(200);

const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[^\p{Cc}\p{Cf}]*$/u, "must not contain hidden characters"),
});
// Does not repeat the signup rules: a password that breaks them is simply wrong.
const loginSchema = z.object({ email: z.string().max(254), password: z.string().max(200) });

export function authRoutes(
  app: FastifyInstance,
  db: Pool,
  guard: Guard,
  createLimiter: CreateLimiter,
) {
  // Generous, because many fans can share one address, as can a test with 50 clients.
  const perAddress = createLimiter("address", 300, 10 * MINUTE);
  // Failed logins only. Per address and account, so a stranger cannot lock someone out.
  const failures = createLimiter("login", 10, 15 * MINUTE);

  async function limitAddress(ip: string) {
    const wait = await perAddress.attempt(ip);
    if (wait > 0) throw rateLimited(wait);
  }

  app.post("/api/auth/signup", async (request, reply) => {
    await limitAddress(request.ip);
    const user = await createFan(db, parseBody(signupSchema, request.body));
    if (!user) throw new HttpError(409, "EMAIL_TAKEN", "This email already has an account");
    return reply.status(201).send({ token: await guard.issueToken(user.id), user });
  });

  app.post("/api/auth/login", async (request) => {
    await limitAddress(request.ip);
    const body = parseBody(loginSchema, request.body);
    const email = body.email.trim().toLowerCase();
    // Counted before checking, so that many guesses sent at once cannot slip through.
    const key = `${request.ip} ${email}`;
    const wait = await failures.attempt(key);
    if (wait > 0) throw rateLimited(wait);
    const user = await checkLogin(db, email, body.password);
    if (!user) throw new HttpError(401, "INVALID_CREDENTIALS", "Wrong email or password");
    await failures.reset(key);
    return { token: await guard.issueToken(user.id), user };
  });

  app.get("/api/auth/me", { onRequest: guard.loggedIn }, async (request) => ({
    user: guard.userOf(request),
  }));
}
