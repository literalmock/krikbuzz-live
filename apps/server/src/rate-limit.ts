export interface Limiter {
  /** Records an attempt. Returns 0 if allowed, or the seconds to wait. Refusals do not count. */
  attempt(key: string): number | Promise<number>;
  reset(key: string): void | Promise<void>;
}
/** The name keeps the counts of one limit apart from those of another. */
export type CreateLimiter = (name: string, max: number, windowMs: number) => Limiter;

export const inMemory: CreateLimiter = (_name, max, windowMs) => new RateLimiter(max, windowMs);

/** Allows up to `max` attempts per key in any `windowMs`. Kept in memory, so per instance. */
export class RateLimiter implements Limiter {
  readonly #max: number;
  readonly #windowMs: number;
  readonly #now: () => number;
  readonly #attempts = new Map<string, number[]>();
  #nextSweep = 0;

  constructor(max: number, windowMs: number, now: () => number = Date.now) {
    this.#max = max;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  /** Records an attempt. Returns 0 if allowed, or the seconds to wait. Refusals do not count. */
  attempt(key: string): number {
    const now = this.#now();
    this.#sweep(now);
    const recent = (this.#attempts.get(key) ?? []).filter((time) => time > now - this.#windowMs);
    const oldest = recent[0];
    if (recent.length >= this.#max && oldest !== undefined) {
      return Math.ceil((oldest + this.#windowMs - now) / 1000);
    }
    recent.push(now);
    this.#attempts.set(key, recent);
    return 0;
  }

  reset(key: string): void {
    this.#attempts.delete(key);
  }

  /** Forgets keys that have gone quiet, so the map cannot grow for ever. */
  #sweep(now: number): void {
    if (now < this.#nextSweep) return;
    this.#nextSweep = now + this.#windowMs;
    for (const [key, times] of this.#attempts) {
      if ((times.at(-1) ?? 0) <= now - this.#windowMs) this.#attempts.delete(key);
    }
  }
}
