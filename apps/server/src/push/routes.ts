import { ECDH } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { HttpError, parseBody, rateLimited } from "../http-error.ts";
import { lastSeq } from "../match/queries.ts";
import { matchNotFound } from "../match/routes.ts";
import type { CreateLimiter } from "../rate-limit.ts";

/** The push services of Chrome and Edge, Firefox, Safari, and Windows. */
const SERVICES =
  /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

/** This server sends requests to the address, so it must not lead anywhere else. */
function isPushService(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username, password } = new URL(address);
  return protocol === "https:" && port === "" && !username && !password && SERVICES.test(hostname);
}

function isPublicKey(key: string): boolean {
  try {
    ECDH.convertKey(key, "prime256v1", "base64url");
    return true;
  } catch {
    return false;
  }
}

const endpoint = z.string().max(1000).refine(isPushService, "is not a known push service");
const subscribeSchema = z.object({
  endpoint,
  keys: z.object({
    // 65 and 16 bytes, as every browser sends them.
    p256dh: z
      .string()
      .regex(/^[\w-]{87}$/)
      .refine(isPublicKey, "is not a public key"),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
});
const unsubscribeSchema = z.object({ endpoint });

type MatchRoute = { Params: { id: string } };

/** Alerts belong to a device, not to an account, so nobody has to log in. */
export function pushRoutes(
  app: FastifyInstance,
  db: Pool,
  /** Null if this server cannot send alerts. */
  publicKey: string | null,
  createLimiter: CreateLimiter,
) {
  const perAddress = createLimiter("push", 60, 60_000);
  async function limitAddress(ip: string) {
    const wait = await perAddress.attempt(ip);
    if (wait > 0) throw rateLimited(wait);
  }

  app.get("/api/push/key", () => ({ publicKey }));

  app.post<MatchRoute>("/api/matches/:id/push", async (request, reply) => {
    await limitAddress(request.ip);
    if (!publicKey) throw new HttpError(503, "PUSH_UNAVAILABLE", "Alerts are not set up");
    const { endpoint, keys } = parseBody(subscribeSchema, request.body);
    const { id } = request.params;
    if ((await lastSeq(db, id)) === null) throw matchNotFound();
    await db.query(
      `INSERT INTO push_subscriptions (match_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (match_id, endpoint) DO UPDATE SET p256dh = $3, auth = $4`,
      [id, endpoint, keys.p256dh, keys.auth],
    );
    return reply.status(201).send({ subscribed: true });
  });

  app.delete<MatchRoute>("/api/matches/:id/push", async (request) => {
    await limitAddress(request.ip);
    // Knowing the address is proof enough: it is long, random and known only to the device.
    const { endpoint } = parseBody(unsubscribeSchema, request.body);
    await db.query("DELETE FROM push_subscriptions WHERE match_id = $1 AND endpoint = $2", [
      request.params.id,
      endpoint,
    ]);
    return { subscribed: false };
  });
}
