import { setTimeout as sleep } from "node:timers/promises";

const URL = "https://api.groq.com/openai/v1/chat/completions";

export interface Prompt {
  system: string;
  user: string;
  maxTokens: number;
}
/** Asks for a JSON answer and returns its parsed value. Throws if no model gave one in time. */
export type AskJson = (prompt: Prompt, timeoutMs: number) => Promise<unknown>;

interface Options {
  apiKey: string;
  /** Tried in order. Each has its own free limits, so a busy one is skipped until it is free. */
  models: string[];
  log: { warn(details: object, message: string): void };
  fetch?: typeof globalThis.fetch;
  now?: () => number;
}

/** How long to leave a model alone after it failed. */
function restSeconds(status: number, headers: Headers): number {
  if (status === 429) return Number(headers.get("retry-after")) || 60;
  if (status === 401 || status === 403 || status === 404) return 600; // Will not fix itself soon.
  return status >= 500 ? 10 : 0;
}

export function createGroq(options: Options): AskJson {
  const { apiKey, models, log, fetch = globalThis.fetch, now = Date.now } = options;
  const restingUntil = new Map<string, number>();

  async function ask(model: string, prompt: Prompt, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(URL, {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
        temperature: 0,
        reasoning_effort: "low",
        max_completion_tokens: prompt.maxTokens,
        response_format: { type: "json_object" },
      }),
    });
    if (!response.ok) {
      const seconds = restSeconds(response.status, response.headers);
      restingUntil.set(model, now() + seconds * 1000);
      // The body is not logged: it can repeat what a fan wrote.
      throw new Error(`HTTP ${response.status}, resting for ${seconds} s`);
    }
    const body = await response.json();
    return JSON.parse(body.choices[0].message.content);
  }

  return async (prompt, timeoutMs) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    for (const model of models) {
      if (deadline.aborted) break;
      if ((restingUntil.get(model) ?? 0) > now()) continue;
      // A stuck model leaves time for the next one.
      const share = AbortSignal.timeout(Math.ceil(timeoutMs * 0.6));
      try {
        return await ask(model, prompt, AbortSignal.any([deadline, share]));
      } catch (error) {
        log.warn({ model, reason: String(error) }, "AI model did not answer");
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
