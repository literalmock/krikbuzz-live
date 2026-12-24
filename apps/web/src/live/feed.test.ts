import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { followMatch, reconnectDelay } from "./feed.ts";

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  close() {
    this.onclose?.();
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
  latest().ball(11);
  latest().ball(12);
  latest().close();
  vi.advanceTimersByTime(500);
  expect(latest().url).toBe("ws://test/ws?matchId=demo&since=12");
  latest().onopen?.();
  latest().ball(12);
  latest().ball(13);
  expect(seen).toEqual([11, 12, 13]);
  expect(statuses).toEqual(["connecting", "live", "reconnecting", "live"]);
});

test("a gap triggers a fresh connection instead of a skipped ball", () => {
  const { seen } = follow();
  latest().ball(11);
  latest().ball(13);
  vi.advanceTimersByTime(500);
  expect(latest().url).toContain("since=11");
  expect(seen).toEqual([11]);
});

test("ignores other message types", () => {
  const { seen } = follow();
  latest().onmessage?.({ data: '{"type":"chat"}' });
  expect(seen).toEqual([]);
});

test("stops for good when asked", () => {
  const { stop } = follow();
  latest().close();
  stop();
  vi.advanceTimersByTime(60_000);
  expect(FakeSocket.all).toHaveLength(1);
});

test("waits longer after each failure, up to a limit", () => {
  expect([0, 1, 2, 10].map((n) => reconnectDelay(n, () => 1))).toEqual([500, 1000, 2000, 10_000]);
  expect(reconnectDelay(3, () => 0)).toBe(0);
});
