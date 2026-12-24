import { expect, test, vi } from "vitest";
import { CLEAR_ABUSE, FINE } from "../../../tests/moderation/messages.ts";
import { createGroq, type Prompt } from "../src/ai/groq.ts";
import { createModerator, fitting } from "../src/chat/moderator.ts";
import { isClearlyAbusive } from "../src/chat/word-filter.ts";

test.each(FINE)("the word filter lets through: %s", (text) => {
  expect(isClearlyAbusive(text)).toBe(false);
});
test.each(CLEAR_ABUSE)("the word filter blocks: %s", (text) => {
  expect(isClearlyAbusive(text)).toBe(true);
});

/** Blocks every message that contains "bad". */
const judge = async ({ user }: Prompt) => ({
  blocked: (JSON.parse(user) as { id: number; text: string }[])
    .filter(({ text }) => text.includes("bad"))
    .map(({ id }) => id),
});

test("the AI decides what the words alone do not", async () => {
  const ask = vi.fn(judge);
  const { check } = createModerator(ask);
  expect(await check("nice")).toEqual({ blocked: false, by: "ai" });
  expect(await check("bad")).toEqual({ blocked: true, by: "ai" });
  expect(await check("chutiya")).toEqual({ blocked: true, by: "local" });
  expect(ask).toHaveBeenCalledTimes(2);
});

test("a repeated message is not sent to the AI again", async () => {
  const ask = vi.fn(judge);
  const { check } = createModerator(ask);
  await check("What a catch");
  expect(await check("what a  catch")).toEqual({ blocked: false, by: "ai" });
  expect(ask).toHaveBeenCalledOnce();
});

test("messages that arrive together share requests, and each gets its own answer", async () => {
  const ask = vi.fn(async (prompt: Prompt) => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return judge(prompt);
  });
  const { check } = createModerator(ask);
  const texts = Array.from({ length: 21 }, (_, i) => `${i % 3 === 0 ? "bad" : "good"} ${i}`);
  const verdicts = await Promise.all(texts.map(check));
  expect(verdicts.map(({ blocked }) => blocked)).toEqual(texts.map((_, i) => i % 3 === 0));
  expect(ask).toHaveBeenCalledTimes(2);
});

test("a slow, broken or confused AI leaves the decision to the word filter", async () => {
  const local = { blocked: false, by: "local" };
  const answers = [
    () => new Promise(() => {}),
    () => Promise.reject(new Error("down")),
    async () => ({ blocked: [7] }),
    async () => ({ blocked: ["0"] }),
    async () => ({ verdict: "fine" }),
    async () => null,
  ];
  for (const ask of answers) {
    expect(await createModerator(ask, 50).check("hello")).toEqual(local);
  }
  expect(await createModerator(null).check("hello")).toEqual(local);
  expect(await createModerator(answers[1] ?? null).recheck(["hello"])).toBeNull();
});

test("a request holds at most 20 messages and 1,500 characters", () => {
  expect(fitting(Array(30).fill("short"))).toBe(20);
  expect(fitting(Array(30).fill("x".repeat(300)))).toBe(5);
  expect(fitting(["x".repeat(2000)])).toBe(1);
});

const PROMPT = { system: "s", user: "u", maxTokens: 10 };
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] });

test("a model at its limit rests for as long as Groq says, and the next one steps in", async () => {
  let time = 0;
  const asked: string[] = [];
  const warn = vi.fn();
  const ask = createGroq({
    apiKey: "secret-key",
    models: ["first", "second"],
    log: { warn },
    now: () => time,
    fetch: async (_url, init) => {
      const { model } = JSON.parse(String(init?.body));
      asked.push(model);
      if (model === "first" && time < 20_000) {
        return new Response("{}", { status: 429, headers: { "retry-after": "20" } });
      }
      return reply('{"ok":true}');
    },
  });
  expect(await ask(PROMPT, 1000)).toEqual({ ok: true });
  await ask(PROMPT, 1000);
  time = 20_000;
  await ask(PROMPT, 1000);
  expect(asked).toEqual(["first", "second", "second", "first"]);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-key");
});

test("a stuck model is given up in time to try the next", async () => {
  const ask = createGroq({
    apiKey: "k",
    models: ["stuck", "fine"],
    log: { warn: () => {} },
    fetch: (_url, init) =>
      JSON.parse(String(init?.body)).model === "fine"
        ? Promise.resolve(reply("[]"))
        : new Promise((_, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("timed out")));
          }),
  });
  expect(await ask(PROMPT, 200)).toEqual([]);
});
