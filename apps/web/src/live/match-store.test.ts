import {
  type Ball,
  type ChatMessage,
  currentInnings,
  type Delivery,
  type LeaderboardRow,
  type MatchState,
  newMatch,
  play,
} from "@krikbuzz/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MatchStore } from "./match-store.ts";

const side = (letter: string) => ({
  name: `Team ${letter}`,
  players: Array.from({ length: 11 }, (_, i) => `${letter}${i + 1}`),
});

/** A stand-in for the server: a list of stored balls, and the scorecard they lead to. */
class FakeServer {
  balls: Ball[] = [];
  state!: MatchState;
  run = 0;
  board: LeaderboardRow[] = [];
  chat: ChatMessage[] = [];
  summaries: object[] = [];
  lines: { seq: number; text: string; source: string }[] = [];
  constructor() {
    this.newRun();
  }
  newRun() {
    this.run++;
    this.state = newMatch(side("A"), side("B"));
  }
  bowl(): Ball {
    const innings = currentInnings(this.state);
    const over = Math.floor(innings.legalBalls / 6);
    const delivery: Delivery = {
      striker: innings.striker ?? "",
      nonStriker: innings.nonStriker ?? "",
      bowler: innings.bowler ?? `B${11 - (over % 5)}`,
      runs: { batter: 1, extras: 0 },
      extraType: null,
      wicket: null,
    };
    const { state, placement, score } = play(this.state, delivery);
    this.state = state;
    const ball: Ball = {
      ...delivery,
      ...placement,
      type: "ball",
      seq: this.balls.length + 1,
      matchId: "demo",
      run: this.run,
      runs: { batter: 1, extras: 0, total: 1 },
      score,
      ts: "",
    };
    this.balls.push(ball);
    return ball;
  }
  respond(path: string) {
    if (path.endsWith("/leaderboard")) return { run: this.run, leaderboard: this.board };
    if (path.endsWith("/summaries")) return { summaries: this.summaries };
    if (path.includes("/commentary")) return { commentary: this.lines };
    if (path.endsWith("/chat")) return { messages: this.chat };
    const since = /since=(\d+)/.exec(path)?.[1];
    if (since !== undefined) return { balls: this.balls.filter((b) => b.seq > Number(since)) };
    const { state, run } = this;
    return { match: { state, run, seq: this.balls.length, previousResult: null } };
  }
}

class FakeSocket {
  static current: FakeSocket;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() {
    FakeSocket.current = this;
  }
  close() {}
}
const send = (ball: object) => FakeSocket.current.onmessage?.({ data: JSON.stringify(ball) });

let server: FakeServer;
let store: MatchStore;
let unsubscribe: () => void;
let failing = false;
const match = () => {
  const { match: current } = store.getSnapshot();
  if (!current) throw new Error("Not loaded");
  return current;
};

beforeEach(() => {
  failing = false;
  vi.stubGlobal("window", { location: { protocol: "http:", host: "test" } });
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (path: string) => {
    if (failing) throw new Error("offline");
    return Response.json(server.respond(path));
  });
  server = new FakeServer();
  store = new MatchStore("demo");
});
afterEach(() => {
  unsubscribe();
  vi.unstubAllGlobals();
});
async function open() {
  unsubscribe = store.subscribe(() => {});
  await vi.waitFor(() => expect(store.getSnapshot().match).not.toBeNull());
}

test("live balls bring the page to exactly the server's scorecard", async () => {
  for (let i = 0; i < 10; i++) server.bowl();
  await open();
  for (let i = 0; i < 10; i++) send(server.bowl());
  expect(match().state).toEqual(server.state);
  expect(match().balls).toEqual(server.balls);
});

test("earlier balls join the list without gaps or repeats, back to the start", async () => {
  for (let i = 0; i < 80; i++) server.bowl();
  await open();
  expect(match().hasEarlier).toBe(true);
  send(server.bowl());
  for (let pages = 0; match().hasEarlier && pages < 10; pages++) {
    // Only whole overs are listed, so each one adds up.
    expect(match().balls[0]?.ballInOver).toBe(1);
    await store.loadEarlier();
  }
  expect(match().hasEarlier).toBe(false);
  expect(match().balls).toEqual(server.balls);
});

test("a new match replaces the old one and its balls", async () => {
  for (let i = 0; i < 5; i++) server.bowl();
  await open();
  server.newRun();
  send(server.bowl());
  await vi.waitFor(() => expect(match().run).toBe(2));
  expect(match().balls.map((ball) => ball.seq)).toEqual([6]);
  expect(match().hasEarlier).toBe(false);
  send(server.bowl());
  expect(match().state).toEqual(server.state);
});

test("a failed load is reported, and trying again works", async () => {
  server.bowl();
  failing = true;
  unsubscribe = store.subscribe(() => {});
  await vi.waitFor(() => expect(store.getSnapshot().problem).toBe("unreachable"));
  failing = false;
  store.retry();
  await vi.waitFor(() => expect(store.getSnapshot().problem).toBeNull());
  expect(match().seq).toBe(1);
});

test("a match without a ball yet is not reported as a connection problem", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ match: { state: null, seq: 0, run: null } }));
  unsubscribe = store.subscribe(() => {});
  await vi.waitFor(() => expect(store.getSnapshot().problem).toBe("not-started"));
});

test("the leaderboard loads, then changes with each message", async () => {
  server.bowl();
  const row = { rank: 1, name: "Asha", points: 3, exact: 0, predictions: 1 };
  server.board = [row];
  await open();
  await vi.waitFor(() =>
    expect(store.getSnapshot().leaderboard).toEqual({ run: 1, leaderboard: [row] }),
  );
  const next = { run: 1, leaderboard: [{ ...row, points: 13, exact: 1, predictions: 2 }] };
  send({ type: "leaderboard", ...next });
  expect(store.getSnapshot().leaderboard).toEqual(next);
  expect(match().state).toEqual(server.state);
});

test("chat keeps its order through loading, repeats, removals and reconnecting", async () => {
  const say = (id: number): ChatMessage => ({
    id: String(id),
    user: { name: "Asha" },
    text: `message ${id}`,
    ball: "0.1",
    ts: "",
  });
  const shown = () => store.getSnapshot().chat?.map(({ id }) => Number(id));
  server.bowl();
  server.chat = [say(8), say(9)];
  await open();
  send({ type: "ready" });
  await vi.waitFor(() => expect(shown()).toEqual([8, 9]));
  send({ type: "chat", ...say(11) });
  store.addChat(say(10)); // The reply to the fan's own message, overtaken by another fan's.
  send({ type: "chat", ...say(10) });
  expect(shown()).toEqual([8, 9, 10, 11]);
  expect(store.getSnapshot().chat?.at(-1)).toEqual(say(11));
  send({ type: "chat_removed", id: "9" });
  expect(shown()).toEqual([8, 10, 11]);
  // The server's list may have been read just before the removal.
  server.chat = [say(9), say(10), say(11), say(12)];
  send({ type: "ready" });
  await vi.waitFor(() => expect(shown()).toEqual([10, 11, 12]));
});

test("AI lines join their balls, loaded or live, and plain ones are left out", async () => {
  server.bowl();
  server.bowl();
  server.lines = [
    { seq: 1, text: "A bright start.", source: "ai" },
    { seq: 2, text: "1 run", source: "template" },
  ];
  await open();
  send({ type: "ready" });
  await vi.waitFor(() =>
    expect([...store.getSnapshot().commentary]).toEqual([[1, "A bright start."]]),
  );
  send({ type: "commentary", seq: 2, text: "They keep it moving.", source: "ai" });
  expect(store.getSnapshot().commentary.get(2)).toBe("They keep it moving.");
  expect(match().state).toEqual(server.state);
});

test("an innings summary loads, is replaced live, and is loaded again when told to", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const plain = { run: 1, innings: 1, summary: "Plain", highlights: ["a", "b", "c"] };
  server.bowl();
  server.summaries = [plain];
  await open();
  send({ type: "ready" });
  await vi.waitFor(() => expect(store.getSnapshot().summary).toEqual(plain));
  send({ type: "innings_summary", ...plain, summary: "Better" });
  expect(store.getSnapshot().summary).toEqual({ ...plain, summary: "Better" });
  server.summaries = [{ ...plain, summary: "Missed" }];
  server.board = [{ rank: 1, name: "Asha", points: 3, exact: 0, predictions: 1 }];
  send({ type: "reload" });
  await vi.waitFor(() => expect(store.getSnapshot().summary?.summary).toBe("Missed"));
  await vi.waitFor(() => expect(store.getSnapshot().leaderboard?.leaderboard).toHaveLength(1));
  vi.restoreAllMocks();
});

test("without a network, the last score seen is shown, and replaced once the server is back", async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  for (let i = 0; i < 50; i++) server.bowl();
  await open();
  while (match().hasEarlier) await store.loadEarlier();
  send({ type: "ready" });
  send(server.bowl());
  const seen = server.balls.length;
  const { state } = match();
  unsubscribe();

  failing = true;
  store = new MatchStore("demo");
  await open();
  expect(store.getSnapshot().savedAt).toBeGreaterThan(0);
  await vi.waitFor(() => expect(store.getSnapshot().problem).toBe("unreachable"));
  expect(match()).toMatchObject({ seq: seen, state, hasEarlier: true });
  // Only recent, whole overs are kept.
  expect(match().balls.length).toBeLessThan(33);
  expect(match().balls[0]?.ballInOver).toBe(1);
  expect(match().balls.at(-1)?.seq).toBe(seen);

  failing = false;
  server.bowl();
  store.retry();
  await vi.waitFor(() => expect(store.getSnapshot().savedAt).toBeNull());
  expect(match().state).toEqual(server.state);
});
