import { type Ball, describe } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { sendNotification } from "web-push";

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Hands one alert to the push service of a browser. Fails with a `statusCode` if refused. */
export type SendPush = (to: Subscription, payload: string) => Promise<unknown>;

export function createSender(vapidDetails: {
  subject: string;
  publicKey: string;
  privateKey: string;
}): SendPush {
  return (to, payload) =>
    sendNotification(to, payload, {
      vapidDetails,
      // A phone that was off for longer has missed the moment.
      TTL: 120,
      urgency: "high",
      // Of several waiting for a phone, only the newest is delivered.
      topic: "wicket",
      timeout: 10_000,
    });
}

/** What the service worker shows. */
export function alertFor(ball: Ball): { title: string; body: string } {
  const { battingTeam, score } = ball;
  return {
    title: `Wicket! ${battingTeam} ${score.runs}/${score.wickets}`,
    body: `${describe(ball).replace("Out! ", "")} ${score.overs} overs.`,
  };
}

const AT_ONCE = 50;

interface Options {
  db: Pool;
  send: SendPush;
  log: { warn(details: object, message: string): void };
}

/** Tells every subscribed device about a wicket. Does nothing for other balls. */
export async function alertWicket({ db, send, log }: Options, ball: Ball): Promise<void> {
  if (!ball.wicket) return;
  const payload = JSON.stringify(alertFor(ball));
  let after = "0";
  for (;;) {
    const { rows } = await db.query<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions
       WHERE match_id = $1 AND id > $2 ORDER BY id LIMIT ${AT_ONCE}`,
      [ball.matchId, after],
    );
    const last = rows.at(-1);
    if (!last) return;
    after = last.id;
    const gone: string[] = [];
    const problems: unknown[] = [];
    await Promise.all(
      rows.map(async ({ id, endpoint, p256dh, auth }) => {
        try {
          await send({ endpoint, keys: { p256dh, auth } }, payload);
        } catch (error) {
          const { statusCode, message } = error as { statusCode?: number; message?: string };
          // The fan has turned alerts off, or removed the app.
          if (statusCode === 404 || statusCode === 410) gone.push(id);
          else problems.push(statusCode ?? message);
        }
      }),
    );
    if (gone.length > 0) {
      await db.query("DELETE FROM push_subscriptions WHERE id = ANY($1::bigint[])", [gone]);
    }
    // Not tried again: by then the news is old. Addresses are private, so they are not logged.
    if (problems.length > 0) {
      log.warn({ failed: problems.length, first: problems[0] }, "Wicket alerts not delivered");
    }
  }
}
