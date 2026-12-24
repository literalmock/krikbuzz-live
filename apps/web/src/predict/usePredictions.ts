import type { ApiError, Bucket, OverRef, Prediction } from "@krikbuzz/shared";
import { useCallback, useEffect, useState } from "react";
import { logOut, type Session } from "../account/session.ts";

const sameOver = (a: OverRef, b: OverRef) =>
  a.run === b.run && a.innings === b.innings && a.over === b.over;

/** The fan's own predictions for this match and the next one, and a way to add to them. */
export function usePredictions(matchId: string, run: number, session: Session | null) {
  const token = session?.token;
  const [predictions, setPredictions] = useState<Prediction[] | null>(null);
  const [failed, setFailed] = useState(false);
  const path = `/api/matches/${matchId}/predictions`;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setFailed(false);
      try {
        const response = await fetch(`${path}/me`, {
          headers: { authorization: `Bearer ${token}` },
          ...(signal && { signal }),
        });
        if (!response.ok) throw new Error(`Returned ${response.status}`);
        setPredictions((await response.json()).predictions);
      } catch {
        if (!signal?.aborted) setFailed(true);
      }
    },
    [path, token],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new match has its own predictions.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, run]);

  /** Saves a prediction. Returns a message to show if it did not work. */
  async function predict(over: OverRef, bucket: Bucket): Promise<string | null> {
    let response: Response;
    try {
      response = await fetch(path, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ ...over, bucket }),
      });
    } catch {
      return "Your pick was not saved. Check your connection and try again.";
    }
    const body: { prediction: Prediction } | ApiError | null = await response
      .json()
      .catch(() => null);
    if (body && "prediction" in body) {
      const { prediction } = body;
      setPredictions((list) => [
        prediction,
        ...(list ?? []).filter((other) => !sameOver(other, prediction)),
      ]);
      return null;
    }
    switch (body?.error.code) {
      case "PREDICTION_LOCKED":
        return `Over ${over.over} had already started, so that pick did not count.`;
      case "ALREADY_PREDICTED": // From another tab or phone.
        await load();
        return "You had already picked for this over.";
      case "RATE_LIMITED":
        return `${body.error.message}.`;
      case "UNAUTHENTICATED":
        logOut();
        return "Your login has ended. Log in again to predict.";
      default:
        return "Your pick was not saved. Try again in a moment.";
    }
  }

  const find = (over: OverRef) => predictions?.find((other) => sameOver(other, over));
  return { predictions, failed, reload: () => void load(), predict, find };
}
