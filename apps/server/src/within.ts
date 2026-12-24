import { setTimeout as sleep } from "node:timers/promises";

/** Resolves to null if the promise takes longer than this or fails. */
export async function within<T>(ms: number, promise: Promise<T>): Promise<T | null> {
  const timer = new AbortController();
  try {
    return await Promise.race([
      promise.catch(() => null),
      sleep(ms, null, { signal: timer.signal }).catch(() => null),
    ]);
  } finally {
    timer.abort();
  }
}
