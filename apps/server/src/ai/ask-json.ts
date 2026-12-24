import { setTimeout as sleep } from "node:timers/promises";

export interface Prompt {
  system: string;
  user: string;
  maxTokens: number;
  /** 0 for the most predictable answer. Higher gives more variety. */
  temperature?: number;
}
/** Asks for a JSON answer and returns its parsed value. Throws if no model gave one in time. */
export type AskJson = (prompt: Prompt, timeoutMs: number) => Promise<unknown>;

export type Fetch = typeof globalThis.fetch;

/** One model of one provider. Returns the text of its answer. */
export interface Model {
  name: string;
  ask(prompt: Prompt, signal: AbortSignal): Promise<string>;
}

/** A refusal from a provider. Never holds the response body, which can repeat what a fan wrote. */
export class ModelError extends Error {
  readonly restSeconds: number;

  /** `wait` is how long the provider asked for, if it said. */
  constructor(status: number, wait?: number) {
    let rest = status >= 500 ? 10 : 0;
    if (status === 429) rest = wait || 60;
    if (status === 401 || status === 403 || status === 404) rest = 600; // Will not fix itself soon.
    super(`HTTP ${status}, resting for ${rest} s`);
    this.restSeconds = rest;
  }
}

interface Options {
  /** Tried in order. Each has its own free limits, so a busy one is skipped until it is free. */
  models: Model[];
  log: { warn(details: object, message: string): void };
  now?: () => number;
}

/** Null without any models, which means that this feature has no AI. */
export function createAskJson({ models, log, now = Date.now }: Options): AskJson | null {
  if (models.length === 0) return null;
  const restingUntil = new Map<string, number>();

  return async (prompt, timeoutMs) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    for (const model of models) {
      if (deadline.aborted) break;
      if ((restingUntil.get(model.name) ?? 0) > now()) continue;
      // A stuck model leaves time for the next one.
      const share = AbortSignal.timeout(Math.ceil(timeoutMs * 0.6));
      try {
        const text = await model.ask(prompt, AbortSignal.any([deadline, share]));
        return JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, ""));
      } catch (error) {
        if (error instanceof ModelError) {
          restingUntil.set(model.name, now() + error.restSeconds * 1000);
        }
        // Only our own messages are logged in full, because others may quote the answer.
        const reason = error instanceof ModelError ? error.message : (error as Error)?.name;
        log.warn({ model: model.name, reason }, "AI model did not answer");
      }
    }
    throw new Error("No AI model is available");
  };
}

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
