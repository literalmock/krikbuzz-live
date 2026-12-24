import { expect, test, vi } from "vitest";
import { createAskJson, type Fetch } from "../src/ai/ask-json.ts";
import { geminiModel } from "../src/ai/gemini.ts";
import { groqModel } from "../src/ai/groq.ts";

const PROMPT = { system: "s", user: "u", maxTokens: 10 };
const fromGroq = (content: string) => Response.json({ choices: [{ message: { content } }] });
const fromGemini = (...parts: object[]) => Response.json({ candidates: [{ content: { parts } }] });

test("a model at its limit rests for as long as the provider says, and the next steps in", async () => {
  let time = 0;
  const asked: string[] = [];
  const warn = vi.fn();
  const limited =
    (provider: string, answer: () => Response, refusal: () => Response): Fetch =>
    async () => {
      asked.push(provider);
      return time < 20_000 ? refusal() : answer();
    };
  const ask = createAskJson({
    models: [
      geminiModel(
        "first",
        "secret-key",
        limited(
          "gemini",
          () => fromGemini({ text: "hidden", thought: true }, { text: '```json\n{"ok":1}\n```' }),
          () => new Response('{"error":{"details":[{"retryDelay": "19.2s"}]}}', { status: 429 }),
        ),
      ),
      groqModel("second", "secret-key", async () => {
        asked.push("groq");
        return fromGroq('{"ok":2}');
      }),
    ],
    log: { warn },
    now: () => time,
  });
  expect(await ask?.(PROMPT, 1000)).toEqual({ ok: 2 });
  await ask?.(PROMPT, 1000);
  time = 20_000;
  expect(await ask?.(PROMPT, 1000)).toEqual({ ok: 1 });
  expect(asked).toEqual(["gemini", "groq", "groq", "gemini"]);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-key");
});

test("a stuck model is given up in time to try the next, and all failing is an error", async () => {
  const stuck: Fetch = (_url, init) =>
    new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("timed out")));
    });
  const log = { warn: () => {} };
  const second = groqModel("fine", "k", async () => fromGroq("[]"));
  const ask = createAskJson({ models: [groqModel("stuck", "k", stuck), second], log });
  expect(await ask?.(PROMPT, 200)).toEqual([]);
  const broken = createAskJson({
    models: [groqModel("odd", "k", async () => fromGroq("Hi!"))],
    log,
  });
  await expect(broken?.(PROMPT, 200)).rejects.toThrow("No AI model");
  expect(createAskJson({ models: [], log })).toBeNull();
});
