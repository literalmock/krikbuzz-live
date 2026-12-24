import type { Ball } from "@krikbuzz/shared";
import type { Pool } from "pg";
import type { WebSocket } from "ws";
import { ballPages, lastSeq } from "../match/queries.ts";

export const CLOSE = { badRequest: 4400, notFound: 4404, tryAgain: 1013, goingAway: 1001 } as const;

interface Client {
  socket: WebSocket;
  matchId: string;
  /** The last ball sent. Each ball sent must be exactly the next one. */
  cursor: number;
  /** Live balls waiting while stored ones are sent, or null once the client is live. */
  held: { seq: number; text: string }[] | null;
}

interface Limits {
  /** Unsent bytes a live client may build up before it is dropped. */
  maxBuffered?: number;
  /** Live balls a client may fall behind during a replay. */
  maxHeld?: number;
}

/** Sends every ball of a match to every connected fan, in order and exactly once. */
export class Hub {
  readonly #db: Pool;
  readonly #maxBuffered: number;
  readonly #maxHeld: number;
  readonly #rooms = new Map<string, Set<Client>>();

  constructor(db: Pool, { maxBuffered = 1024 * 1024, maxHeld = 1000 }: Limits = {}) {
    this.#db = db;
    this.#maxBuffered = maxBuffered;
    this.#maxHeld = maxHeld;
  }

  /** Sends stored balls after `since`, then live ones. Without `since`, only live balls. */
  async connect(socket: WebSocket, matchId: string, since: number | null): Promise<void> {
    const client: Client = { socket, matchId, cursor: 0, held: [] };
    // Join before reading the database. A ball stored after the read is then held, never missed.
    this.#join(client);
    socket.once("close", () => this.#leave(client));
    try {
      const latest = await lastSeq(this.#db, matchId);
      if (latest === null) {
        this.#drop(client, CLOSE.notFound, "Match not found");
        return;
      }
      client.cursor = Math.min(since ?? latest, latest);
      await this.#catchUp(client, latest, true);
    } catch {
      this.#drop(client, CLOSE.tryAgain, "Replay failed, reconnect");
    }
  }

  /** Call only after the ball is committed, so that replay can always find it. */
  publishBall(ball: Ball): void {
    const text = JSON.stringify(ball);
    for (const client of this.#rooms.get(ball.matchId) ?? []) {
      if (client.held) {
        client.held.push({ seq: ball.seq, text });
        if (client.held.length > this.#maxHeld) {
          this.#drop(client, CLOSE.tryAgain, "Too slow, reconnect");
        }
      } else {
        this.#sendLive(client, ball.seq, text);
      }
    }
  }

  /**
   * Sends anything that is not a ball. It is not numbered or replayed, so a client that was away
   * loads the current value over HTTP instead.
   */
  publish(matchId: string, message: object): void {
    const text = JSON.stringify(message);
    for (const { socket } of this.#rooms.get(matchId) ?? []) {
      if (socket.bufferedAmount <= this.#maxBuffered) socket.send(text);
    }
  }

  /** The same message for the fans of every match. */
  publishEverywhere(message: object): void {
    for (const matchId of this.#rooms.keys()) this.publish(matchId, message);
  }

  /**
   * Sends balls that another instance bowled but that never reached this one, from the database.
   * One read serves the whole room, however many fans are in it.
   */
  async fetchMissing(): Promise<void> {
    for (const [matchId, room] of this.#rooms) {
      const latest = await lastSeq(this.#db, matchId);
      const cursors = [...room].flatMap(({ held, cursor }) => (held ? [] : cursor));
      if (latest === null || cursors.length === 0) continue;
      const from = Math.min(...cursors);
      for await (const page of ballPages(this.#db, matchId, from, latest)) {
        for (const text of page) this.publishBall(JSON.parse(text));
      }
    }
  }

  /** Disconnects everyone, for shutdown. Clients reconnect and catch up. */
  close(): void {
    for (const room of [...this.#rooms.values()]) {
      for (const client of [...room]) this.#drop(client, CLOSE.goingAway, "Server restarting");
    }
  }

  #sendLive(client: Client, seq: number, text: string): void {
    if (seq <= client.cursor) return;
    if (seq > client.cursor + 1) {
      // A ball never reached this hub. Fetch what is missing before sending anything newer.
      client.held = [{ seq, text }];
      this.#catchUp(client, seq).catch(() =>
        this.#drop(client, CLOSE.tryAgain, "Replay failed, reconnect"),
      );
      return;
    }
    if (client.socket.bufferedAmount > this.#maxBuffered) {
      this.#drop(client, CLOSE.tryAgain, "Too slow, reconnect");
      return;
    }
    client.socket.send(text);
    client.cursor = seq;
  }

  /** Sends stored balls up to `until`, then whatever was held meanwhile, and goes live. */
  async #catchUp(client: Client, until: number, connecting = false): Promise<void> {
    for await (const page of ballPages(this.#db, client.matchId, client.cursor, until)) {
      // Waiting for each page to leave keeps a slow client's replay out of memory.
      if (!(await sendAll(client.socket, page))) return;
    }
    client.cursor = Math.max(client.cursor, until);
    // Lets the page stop saying that it is catching up.
    if (connecting) client.socket.send('{"type":"ready"}');
    // No await from here on, so no ball can arrive in between.
    const held = client.held ?? [];
    client.held = null;
    for (const [i, ball] of held.entries()) {
      this.#sendLive(client, ball.seq, ball.text);
      if (client.held) {
        // A gap among the held balls: another catch-up has started and will send the rest.
        (client.held as Client["held"] & object).push(...held.slice(i + 1));
        return;
      }
    }
  }

  #join(client: Client): void {
    const room = this.#rooms.get(client.matchId);
    if (room) room.add(client);
    else this.#rooms.set(client.matchId, new Set([client]));
  }

  #leave(client: Client): void {
    const room = this.#rooms.get(client.matchId);
    room?.delete(client);
    if (room?.size === 0) this.#rooms.delete(client.matchId);
  }

  #drop(client: Client, code: number, reason: string): void {
    this.#leave(client);
    client.socket.close(code, reason);
  }
}

/** Resolves once the messages have been handed to the network, or to false if the client left. */
function sendAll(socket: WebSocket, messages: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    if (socket.readyState !== socket.OPEN) return resolve(false);
    messages.forEach((text, i) => {
      if (i < messages.length - 1) socket.send(text, () => {});
      else socket.send(text, (error) => resolve(!error));
    });
  });
}
