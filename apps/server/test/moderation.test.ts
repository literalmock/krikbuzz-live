import { expect, test, vi } from "vitest";
import { CLEAR_ABUSE, FINE } from "../../../tests/ai/chat-messages.ts";
import type { Prompt } from "../src/ai/ask-json.ts";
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
