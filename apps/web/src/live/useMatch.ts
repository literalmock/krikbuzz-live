import { applyBall, type Ball, type MatchState } from "@krikbuzz/shared";
import { useEffect, useState } from "react";
import { type FeedStatus, followMatch } from "./feed.ts";

const RECENT = 12;

export interface LiveMatch {
  state: MatchState;
  seq: number;
  run: number;
  /** Newest first. */
  recent: Ball[];
}

async function getJson(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function loadMatch(id: string, signal: AbortSignal): Promise<LiveMatch> {
  const { match } = await getJson(`/api/matches/${id}`, signal);
  if (!match.state) throw new Error("The match has not started");
  const since = Math.max(0, match.seq - RECENT);
  const { balls } = await getJson(`/api/matches/${id}/balls?since=${since}`, signal);
  const recent = (balls as Ball[]).filter((ball) => ball.seq <= match.seq).reverse();
  return { state: match.state, seq: match.seq, run: match.run, recent };
}

/** Loads the scorecard once, then keeps it current by applying each live ball. */
export function useMatch(id: string) {
  const [match, setMatch] = useState<LiveMatch | null>(null);
  const [status, setStatus] = useState<FeedStatus>("connecting");
  const [failed, setFailed] = useState(false);
  // Changing this loads the match again.
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt restarts the effect on purpose.
  useEffect(() => {
    const controller = new AbortController();
    let stop = () => {};
    let retry: ReturnType<typeof setTimeout> | undefined;

    loadMatch(id, controller.signal)
      .then((loaded) => {
        let current = loaded;
        setFailed(false);
        setMatch(current);
        const { protocol, host } = window.location;
        stop = followMatch({
          url: `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`,
          matchId: id,
          since: current.seq,
          onStatus: setStatus,
          onBall: (ball) => {
            if (ball.run !== current.run) {
              // A new match has begun, with teams we have not loaded yet.
              stop();
              setAttempt((n) => n + 1);
              return;
            }
            current = {
              ...current,
              seq: ball.seq,
              state: applyBall(current.state, ball),
              recent: [ball, ...current.recent].slice(0, RECENT),
            };
            setMatch(current);
          },
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFailed(true);
        retry = setTimeout(() => setAttempt((n) => n + 1), 2000);
      });

    return () => {
      controller.abort();
      clearTimeout(retry);
      stop();
    };
  }, [id, attempt]);

  return { match, status, failed };
}
