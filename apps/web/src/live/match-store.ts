import {
  applyBall,
  type Ball,
  type ChatMessage,
  type InningsSummary,
  type MatchResult,
  type MatchState,
} from "@krikbuzz/shared";
import { type CommentaryLine, type FeedStatus, followMatch, type Leaderboard } from "./feed.ts";
import { loadSaved, saveMatch } from "./saved-match.ts";

export type { Leaderboard };

/** Balls loaded at first, and each time the fan asks for earlier ones. About five overs. */
const PAGE = 32;
const RETRY_MS = 3000;
/** How long to wait for the match before showing the one saved on this device. */
const PATIENCE_MS = 3000;
/** Older messages leave the page, so a long match does not slow it down. */
const MAX_CHAT = 200;

export interface LiveMatch {
  state: MatchState;
  seq: number;
  run: number;
  previousResult: MatchResult | null;
  /** This match's balls that have been loaded: whole overs, oldest first, without gaps. */
  balls: Ball[];
  /** False once the first ball of this match is loaded. */
  hasEarlier: boolean;
}

export interface Snapshot {
  match: LiveMatch | null;
  /** When `match` was saved, if it comes from this device and not from the server. */
  savedAt: number | null;
  status: FeedStatus;
  /** Why there is no fresh match to show. Loading is tried again by itself. */
  problem: "unreachable" | "not-started" | null;
  /** The latest ball that arrived live, not from loading or catching up. */
  latest: Ball | null;
  /** Null until it has loaded. */
  leaderboard: Leaderboard | null;
  /** Oldest first. Null until it has loaded. */
  chat: ChatMessage[] | null;
  /** AI lines by the seq of their ball. They come some seconds after it. */
  commentary: ReadonlyMap<number, string>;
  /** The latest finished innings, of this match or the one before. */
  summary: InningsSummary | null;
}

async function getJson(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

/** The oldest over may have lost its first balls, and would not add up. */
function withoutFirstOver(balls: Ball[]): Ball[] {
  const cut = balls[0];
  return balls.filter((b) => b.over !== cut?.over || b.innings !== cut.innings);
}

/** Keeps one match current: loads the scorecard once, then applies each live ball to it. */
export class MatchStore {
  readonly #id: string;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot = {
    match: null,
    savedAt: null,
    status: "connecting",
    problem: null,
    latest: null,
    leaderboard: null,
    chat: null,
    commentary: new Map(),
    summary: null,
  };
  /** Removed messages, in case one is in a list that was already on its way. */
  readonly #removed = new Set<string>();
  #controller = new AbortController();
  #stopFeed = () => {};
  #retry: ReturnType<typeof setTimeout> | undefined;
  #chatRetry: ReturnType<typeof setTimeout> | undefined;
  #reload: ReturnType<typeof setTimeout> | undefined;
  #patience: ReturnType<typeof setTimeout> | undefined;

  constructor(id: string) {
    this.#id = id;
  }

  readonly getSnapshot = (): Snapshot => this.#snapshot;

  /** Runs only while someone is listening. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) void this.#load();
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) this.#stop();
    };
  };

  readonly retry = (): void => void this.#load();

  readonly loadEarlier = async (): Promise<void> => {
    const { match } = this.#snapshot;
    const first = match?.balls[0];
    if (!match?.hasEarlier || !first) return;
    const loaded = await this.#fetchBalls(first.seq - 1 - PAGE, match.run, first.seq);
    const now = this.#snapshot.match;
    // The match may have moved on, or ended, while this was loading.
    if (now?.run !== match.run || now.balls[0]?.seq !== first.seq) return;
    this.#set({ match: { ...now, ...loaded, balls: [...loaded.balls, ...now.balls] } });
    void this.#loadCommentary();
  };

  /** Adds a message, such as the fan's own, which arrives both as a reply and as a broadcast. */
  readonly addChat = (message: ChatMessage): void => {
    const { chat } = this.#snapshot;
    // Until the list has loaded, it will bring this message too.
    if (chat) this.#setChat([...chat, message]);
  };

  /** In order, without repeats or removed messages. */
  #setChat(messages: ChatMessage[]): void {
    const byId = new Map(messages.map((message) => [message.id, message]));
    for (const id of this.#removed) byId.delete(id);
    const chat = [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id)).slice(-MAX_CHAT);
    this.#set({ chat });
  }

  #set(change: Partial<Snapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  #stop(): void {
    this.#controller.abort();
    clearTimeout(this.#retry);
    clearTimeout(this.#chatRetry);
    clearTimeout(this.#reload);
    clearTimeout(this.#patience);
    this.#stopFeed();
    this.#stopFeed = () => {};
  }

  /** Balls of one run after `since` and before `before`. */
  async #fetchBalls(since: number, run: number, before: number) {
    const from = Math.max(0, since);
    const path = `/api/matches/${this.#id}/balls?since=${from}`;
    const { balls } = await getJson(path, this.#controller.signal);
    const wanted = (balls as Ball[]).filter((ball) => ball.seq < before);
    const mine = wanted.filter((ball) => ball.run === run);
    const hasEarlier = from > 0 && mine.length === wanted.length;
    if (!hasEarlier) return { balls: mine, hasEarlier };
    return { balls: withoutFirstOver(mine), hasEarlier };
  }

  /** Keeps the match on this device, so that it can be read without a network. */
  #save(): void {
    const { match } = this.#snapshot;
    if (!match) return;
    const { balls } = match;
    const recent =
      balls.length > PAGE
        ? { balls: withoutFirstOver(balls.slice(-PAGE)), hasEarlier: true }
        : undefined;
    saveMatch(this.#id, { ...match, ...recent });
  }

  /** Something to read while the server does not answer. */
  #showSaved(): void {
    if (this.#snapshot.match) return;
    const saved = loadSaved(this.#id);
    if (saved) this.#set(saved);
  }

  /** Changes come over the live connection. This is for the start, and after being away. */
  async #loadLeaderboard(): Promise<void> {
    try {
      const path = `/api/matches/${this.#id}/leaderboard`;
      this.#set({ leaderboard: await getJson(path, this.#controller.signal) });
    } catch {
      // The next finished over brings a new one.
    }
  }

  #addCommentary(lines: CommentaryLine[]): void {
    const { commentary, match } = this.#snapshot;
    const first = match?.balls[0]?.seq ?? 0;
    // Lines for balls that are no longer listed are let go.
    const kept = [...commentary].filter(([seq]) => seq >= first);
    const added = lines.filter(({ source }) => source === "ai");
    this.#set({ commentary: new Map([...kept, ...added.map((l) => [l.seq, l.text] as const)]) });
  }

  async #loadSummary(): Promise<void> {
    try {
      const path = `/api/matches/${this.#id}/summaries`;
      const { summaries } = await getJson(path, this.#controller.signal);
      this.#set({ summary: summaries[0] ?? null });
    } catch {
      // The next connection tries again.
    }
  }

  /** Lines for every listed ball. Those written from now on arrive over the live connection. */
  async #loadCommentary(): Promise<void> {
    const first = this.#snapshot.match?.balls[0]?.seq;
    if (!first) return;
    try {
      const path = `/api/matches/${this.#id}/commentary?since=${first - 1}`;
      this.#addCommentary((await getJson(path, this.#controller.signal)).commentary);
    } catch {
      // The plain descriptions stay. The next connection tries again.
    }
  }

  /** Runs once live messages are arriving, so that none falls in between. */
  async #loadChat(): Promise<void> {
    clearTimeout(this.#chatRetry);
    const { signal } = this.#controller;
    try {
      const { messages } = await getJson(`/api/matches/${this.#id}/chat`, signal);
      // After a long time away the old messages would leave a gap, so only newer ones are kept.
      const newest = Number(messages.at(-1)?.id ?? 0);
      const newer = (this.#snapshot.chat ?? []).filter(({ id }) => Number(id) > newest);
      if (!signal.aborted) this.#setChat([...messages, ...newer]);
    } catch {
      if (signal.aborted) return;
      this.#chatRetry = setTimeout(() => void this.#loadChat(), RETRY_MS);
    }
  }

  async #load(): Promise<void> {
    this.#stop();
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    this.#patience = setTimeout(() => this.#showSaved(), PATIENCE_MS);
    try {
      const { match } = await getJson(`/api/matches/${this.#id}`, signal);
      if (!match.state) {
        clearTimeout(this.#patience);
        this.#set({ problem: "not-started", match: null, savedAt: null });
        this.#retryLater();
        return;
      }
      const { state, seq, run, previousResult } = match;
      const recent = await this.#fetchBalls(seq - PAGE, run, seq + 1);
      if (signal.aborted) return;
      clearTimeout(this.#patience);
      this.#set({
        problem: null,
        savedAt: null,
        match: { state, seq, run, previousResult, ...recent },
      });
      this.#save();
      this.#follow(seq);
      void this.#loadLeaderboard();
    } catch {
      if (signal.aborted) return;
      this.#showSaved();
      this.#set({ problem: "unreachable" });
      this.#retryLater();
    }
  }

  #retryLater(): void {
    this.#retry = setTimeout(() => void this.#load(), RETRY_MS);
  }

  #follow(since: number): void {
    const { protocol, host } = window.location;
    this.#stopFeed = followMatch({
      url: `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`,
      matchId: this.#id,
      since,
      onStatus: (status) => {
        const wasAway = this.#snapshot.status === "catching-up";
        this.#set({ status });
        if (status === "live" && wasAway) void this.#loadLeaderboard();
        if (status === "live") {
          this.#save();
          void this.#loadChat();
          void this.#loadCommentary();
          void this.#loadSummary();
        }
      },
      onLeaderboard: ({ run, leaderboard }) => this.#set({ leaderboard: { run, leaderboard } }),
      onReload: () => {
        clearTimeout(this.#reload);
        // Spread out, because every fan is told at the same moment.
        this.#reload = setTimeout(() => {
          void this.#loadChat();
          void this.#loadCommentary();
          void this.#loadSummary();
          void this.#loadLeaderboard();
        }, Math.random() * RETRY_MS);
      },
      onSummary: (summary) => this.#set({ summary }),
      onCommentary: (line) => this.#addCommentary([line]),
      onChat: this.addChat,
      onChatRemoved: (id) => {
        this.#removed.add(id);
        if (this.#snapshot.chat) this.#setChat(this.#snapshot.chat);
      },
      onBall: (ball) => {
        const { match, status } = this.#snapshot;
        if (!match) return;
        if (ball.run !== match.run) {
          // A new match has begun, with its own teams and toss.
          void this.#load();
          return;
        }
        this.#set({
          latest: status === "live" ? ball : null,
          match: {
            ...match,
            seq: ball.seq,
            state: applyBall(match.state, ball),
            balls: [...match.balls, ball],
          },
        });
        // While catching up, once at the end is enough.
        if (status === "live") this.#save();
      },
    });
  }
}
