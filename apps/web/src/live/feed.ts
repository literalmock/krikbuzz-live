import type { Ball, ChatMessage, InningsSummary, LeaderboardRow } from "@krikbuzz/shared";

export type FeedStatus = "connecting" | "live" | "reconnecting" | "catching-up";

export interface Leaderboard {
  /** The playing of the match it belongs to. Null before the first ball. */
  run: number | null;
  leaderboard: LeaderboardRow[];
}

/** What was said about one ball. */
export interface CommentaryLine {
  seq: number;
  text: string;
  source: "ai" | "template";
}

type Message =
  | Ball
  | { type: "ready" }
  | ({ type: "leaderboard" } & Leaderboard)
  | ({ type: "chat" } & ChatMessage)
  | { type: "chat_removed"; id: string }
  | ({ type: "commentary" } & CommentaryLine)
  | ({ type: "innings_summary" } & InningsSummary)
  | { type: "reload" };

interface FeedOptions {
  /** Such as "wss://example.com/ws". */
  url: string;
  matchId: string;
  /** Balls after this one are delivered. */
  since: number;
  onBall: (ball: Ball) => void;
  onStatus?: (status: FeedStatus) => void;
  onLeaderboard?: (leaderboard: Leaderboard) => void;
  onChat?: (message: ChatMessage) => void;
  onChatRemoved?: (id: string) => void;
  onCommentary?: (line: CommentaryLine) => void;
  onSummary?: (summary: InningsSummary) => void;
  /** Messages other than balls may have been missed, so load them again. */
  onReload?: () => void;
  /** Replaceable in tests. */
  random?: () => number;
}

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;
/** A live match bowls every 3 s at most, so this much silence means the connection is dead. */
const SILENCE_MS = 10_000;

/** A random wait that grows with each failure, so fans do not all return at the same moment. */
export function reconnectDelay(failures: number, random: () => number = Math.random): number {
  return random() * Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** failures);
}

/**
 * Follows a match, reconnecting whenever the connection drops. Each ball is delivered once and in
 * order, however often that happens. Returns a function that stops it.
 */
export function followMatch(options: FeedOptions): () => void {
  const {
    url,
    matchId,
    onBall,
    onStatus,
    onLeaderboard,
    onChat,
    onChatRemoved,
    onCommentary,
    onSummary,
    onReload,
    random,
  } = options;
  let last = options.since;
  let failures = 0;
  let reconnecting = false;
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;

  /** Lets go of the socket at once. On a dead network its own close event can take minutes. */
  function discard() {
    clearTimeout(silence);
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = undefined;
  }

  function reconnect() {
    discard();
    reconnecting = true;
    onStatus?.("reconnecting");
    clearTimeout(retry);
    retry = setTimeout(connect, reconnectDelay(failures++, random));
  }

  function expectBall() {
    clearTimeout(silence);
    silence = setTimeout(reconnect, SILENCE_MS);
  }

  function connect() {
    clearTimeout(retry);
    retry = undefined;
    socket = new WebSocket(`${url}?${new URLSearchParams({ matchId, since: `${last}` })}`);
    expectBall();
    socket.onopen = () => reconnecting && onStatus?.("catching-up");
    socket.onclose = reconnect;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data) as Message;
      if (message.type === "ready") onStatus?.("live"); // Every missed ball has arrived.
      if (message.type === "leaderboard") onLeaderboard?.(message);
      if (message.type === "commentary") onCommentary?.(message);
      if (message.type === "innings_summary") {
        const { type: _, ...summary } = message;
        onSummary?.(summary);
      }
      if (message.type === "reload") onReload?.();
      if (message.type === "chat_removed") onChatRemoved?.(message.id);
      if (message.type === "chat") {
        const { type: _, ...chat } = message;
        onChat?.(chat);
      }
      if (message.type !== "ball" || message.seq <= last) return;
      if (message.seq !== last + 1) {
        reconnect(); // Something is missing, so ask again from the last good ball.
        return;
      }
      failures = 0; // Only a ball proves the connection works.
      last = message.seq;
      expectBall();
      onBall(message);
    };
  }

  // Try at once when the network returns, instead of waiting out the delay.
  const onOnline = () => {
    if (retry !== undefined) connect();
  };
  globalThis.addEventListener?.("online", onOnline);
  onStatus?.("connecting");
  connect();

  return () => {
    clearTimeout(retry);
    retry = undefined;
    discard();
    globalThis.removeEventListener?.("online", onOnline);
  };
}
