import type { Ball } from "@krikbuzz/shared";

export type FeedStatus = "connecting" | "live" | "reconnecting";

interface FeedOptions {
  /** Such as "wss://example.com/ws". */
  url: string;
  matchId: string;
  /** Balls after this one are delivered. */
  since: number;
  onBall: (ball: Ball) => void;
  onStatus?: (status: FeedStatus) => void;
  /** Replaceable in tests. */
  random?: () => number;
}

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;

/** A random wait that grows with each failure, so fans do not all return at the same moment. */
export function reconnectDelay(failures: number, random: () => number = Math.random): number {
  return random() * Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** failures);
}

/**
 * Follows a match, reconnecting whenever the connection drops. Each ball is delivered once and in
 * order, however often that happens. Returns a function that stops it.
 */
export function followMatch(options: FeedOptions): () => void {
  const { url, matchId, onBall, onStatus, random } = options;
  let last = options.since;
  let failures = 0;
  let stopped = false;
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    timer = undefined;
    const current = new WebSocket(`${url}?${new URLSearchParams({ matchId, since: `${last}` })}`);
    socket = current;
    current.onopen = () => onStatus?.("live");
    current.onmessage = ({ data }) => {
      if (stopped || current !== socket) return;
      const message = JSON.parse(data) as Ball | { type: "other" };
      if (message.type !== "ball" || message.seq <= last) return;
      if (message.seq !== last + 1) {
        current.close(); // Something is missing, so ask again from the last good ball.
        return;
      }
      failures = 0; // Only a ball proves the connection works.
      last = message.seq;
      onBall(message);
    };
    current.onclose = () => {
      if (stopped || current !== socket) return;
      onStatus?.("reconnecting");
      timer = setTimeout(connect, reconnectDelay(failures++, random));
    };
  }

  // Try at once when the network returns, instead of waiting out the delay.
  const onOnline = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    connect();
  };
  globalThis.addEventListener?.("online", onOnline);
  onStatus?.("connecting");
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    globalThis.removeEventListener?.("online", onOnline);
    socket?.close();
  };
}
