import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { followMatch, reconnectDelay } from "./feed.ts";

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  close() {} // Like a dead network: the close event never comes.
  ready() {
    this.onmessage?.({ data: '{"type":"ready"}' });
  }
  ball(seq: number) {
    this.onmessage?.({ data: JSON.stringify({ type: "ball", seq }) });
  }
}
const latest = () => FakeSocket.all.at(-1) as FakeSocket;

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function follow(since = 10) {
  const seen: number[] = [];
  const statuses: string[] = [];
  const stop = followMatch({
    url: "ws://test/ws",
    matchId: "demo",
    since,
    onBall: (ball) => seen.push(ball.seq),
    onStatus: (status) => statuses.push(status),
    random: () => 1,
  });
  return { seen, statuses, stop };
}

test("reconnects from the last ball received and ignores repeats", () => {
  const { seen, statuses } = follow();
  latest().onopen?.();
  latest().ready();
  latest().ball(11);
  latest().ball(12);
  latest().onclose?.();
  vi.advanceTimersByTime(500);
  expect(latest().url).toBe("ws://test/ws?matchId=demo&since=12");
  latest().onopen?.();
  latest().ball(12);
  latest().ball(13);
  expect(statuses.at(-1)).toBe("catching-up"); // Not live until the missed balls are in.
  latest().ready();
  expect(seen).toEqual([11, 12, 13]);
  expect(statuses).toEqual(["connecting", "live", "reconnecting", "catching-up", "live"]);
});

test("a gap triggers a fresh connection instead of a skipped ball", () => {
  const { seen } = follow();
  latest().ball(11);
  latest().ball(13);
  vi.advanceTimersByTime(500);
  expect(latest().url).toContain("since=11");
  expect(seen).toEqual([11]);
});

test("a connection that goes silent is replaced, even if it never reports closing", () => {
  const { seen, statuses } = follow();
  const first = latest();
  first.onopen?.();
  first.ball(11);
  vi.advanceTimersByTime(9_999);
  expect(FakeSocket.all).toHaveLength(1);
  vi.advanceTimersByTime(1 + 500);
  expect(FakeSocket.all).toHaveLength(2);
  expect(statuses.at(-1)).toBe("reconnecting");
  first.ball(12); // The old socket no longer counts.
  latest().ball(12);
  expect(seen).toEqual([11, 12]);
});

test("ignores other message types", () => {
  const { seen } = follow();
  latest().onmessage?.({ data: '{"type":"chat"}' });
  expect(seen).toEqual([]);
});

test("stops for good when asked", () => {
  const { stop } = follow();
  latest().onclose?.();
  stop();
  vi.advanceTimersByTime(60_000);
  expect(FakeSocket.all).toHaveLength(1);
});

test("waits longer after each failure, up to a limit", () => {
  expect([0, 1, 2, 10].map((n) => reconnectDelay(n, () => 1))).toEqual([500, 1000, 2000, 10_000]);
  expect(reconnectDelay(3, () => 0)).toBe(0);
});
