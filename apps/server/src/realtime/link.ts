import { createHash, randomUUID } from "node:crypto";
import type { Ball } from "@krikbuzz/shared";
import { createClient } from "redis";
import { type Limiter, RateLimiter } from "../rate-limit.ts";
import { within } from "../within.ts";
import type { Hub } from "./hub.ts";

type Envelope = { from: string } & ({ ball: Ball } | { matchId: string; message: object });

/** Sends messages to the fans of every instance. */
export interface Link {
  publishBall(ball: Ball): void;
  publish(matchId: string, message: object): void;
  /** A limit that counts across every instance. */
  limiter(name: string, max: number, windowMs: number): Limiter;
  close(): Promise<void>;
}

interface Options {
  hub: Hub;
  /** Without it, this instance is on its own, apart from balls it finds in the database. */
  redisUrl?: string | undefined;
  /** Keeps apart servers that share a Redis but not a database. */
  scope: string;
  log: { info(message: string): void; warn(details: object, message: string): void };
}

/** How often to look in the database for balls that Redis did not bring. */
const CHECK_LINKED_MS = 5000;
const CHECK_ALONE_MS = 1000;
/** Redis answers in about a millisecond, so this much means it is in trouble. */
const REDIS_PATIENCE_MS = 250;

/** Counts attempts in a sorted set by time. A script, so that two instances cannot interleave. */
const ATTEMPT = `
  local t = redis.call('TIME')
  local now = t[1] * 1000 + math.floor(t[2] / 1000)
  local window = tonumber(ARGV[2])
  redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return math.ceil((tonumber(oldest[2]) + window - now) / 1000)
  end
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  return 0`;

/**
 * Each instance sends to its own fans at once and tells the others through Redis. If Redis is away,
 * play goes on: balls are fetched from the database, and limits count per instance.
 */
export function createLink({ hub, redisUrl, scope, log }: Options): Link {
  const me = randomUUID();
  const channel = `krikbuzz:${scope}:events`;
  // Without a queue, messages for a Redis that is away are dropped, not piled up for later.
  const client = redisUrl ? createClient({ url: redisUrl, disableOfflineQueue: true }) : null;
  const subscriber = client?.duplicate({ disableOfflineQueue: false });
  let linked = false;
  let everLinked = false;
  let closing = false;

  function onEvent(text: string) {
    const event = JSON.parse(text) as Envelope;
    if (event.from === me) return; // Our own fans already have it.
    if ("ball" in event) hub.publishBall(event.ball);
    else hub.publish(event.matchId, event.message);
  }

  if (client && subscriber) {
    let lastProblem = "";
    const onError = (error: Error & { code?: string }) => {
      const problem = error.code ?? error.name;
      if (problem !== lastProblem) log.warn({ problem }, "Redis is not available");
      lastProblem = problem;
    };
    client.on("error", onError);
    subscriber.on("error", (error) => {
      linked = false;
      onError(error);
    });
    subscriber.on("ready", () => {
      linked = true;
      lastProblem = "";
      log.info("Linked to the other instances through Redis");
      // Balls are fetched, but chat sent elsewhere in the meantime has to be loaded again.
      if (everLinked) hub.publishEverywhere({ type: "reload" });
      everLinked = true;
    });
    client.connect().catch(onError);
    subscriber
      .connect()
      .then(() => subscriber.subscribe(channel, onEvent))
      .catch(onError);
  }

  let timer: ReturnType<typeof setTimeout>;
  const check = async () => {
    await hub.fetchMissing().catch(() => {}); // The database is away too. Try again.
    if (!closing) timer = setTimeout(check, linked ? CHECK_LINKED_MS : CHECK_ALONE_MS);
  };
  timer = setTimeout(check, CHECK_ALONE_MS);

  function tell(event: { ball: Ball } | { matchId: string; message: object }) {
    if (!client?.isReady) return;
    client.publish(channel, JSON.stringify({ from: me, ...event })).catch(() => {});
  }

  return {
    publishBall(ball) {
      hub.publishBall(ball);
      tell({ ball });
    },
    publish(matchId, message) {
      hub.publish(matchId, message);
      tell({ matchId, message });
    },
    limiter(name, max, windowMs) {
      const alone = new RateLimiter(max, windowMs);
      // Hashed, because a key can hold an email address.
      const keyOf = (key: string) =>
        `krikbuzz:${scope}:limit:${name}:${createHash("sha256").update(key).digest("base64url")}`;
      return {
        async attempt(key) {
          if (client?.isReady) {
            const wait = await within(
              REDIS_PATIENCE_MS,
              client.eval(ATTEMPT, {
                keys: [keyOf(key)],
                arguments: [String(max), String(windowMs), randomUUID()],
              }),
            );
            if (typeof wait === "number") return wait;
          }
          return alone.attempt(key);
        },
        async reset(key) {
          alone.reset(key);
          if (client?.isReady) await within(REDIS_PATIENCE_MS, client.del(keyOf(key)));
        },
      };
    },
    async close() {
      closing = true;
      clearTimeout(timer);
      client?.destroy();
      subscriber?.destroy();
    },
  };
}
