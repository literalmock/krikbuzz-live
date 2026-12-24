import { afterAll, beforeAll, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { createModerator, type Moderator } from "../src/chat/moderator.ts";
import { recheckOnce } from "../src/chat/rechecker.ts";
import { bowl } from "../src/match/bowl.ts";
import { Hub } from "../src/realtime/hub.ts";
import { createTestDb, TEST_SECRET } from "./test-db.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof buildApp>;
let verdict: Awaited<ReturnType<Moderator["check"]>>;
const sent: { type: string; id: string }[] = [];
const publish = (_matchId: string, message: object) => void sent.push(message as never);

beforeAll(async () => {
  testDb = await createTestDb();
  const hub = new Hub(testDb.db);
  hub.publish = publish;
  const local = createModerator(null);
  const moderator: Moderator = {
    check: async (text) =>
      (await local.check(text)).blocked ? { blocked: true, by: "local" } : verdict,
    recheck: async () => null,
  };
  app = buildApp({ authSecret: TEST_SECRET, db: testDb.db, moderator, hub });
  await testDb.db.query(
    "INSERT INTO matches (id, home_team, away_team, status) VALUES ('demo', 'A', 'B', 'live')",
  );
});
afterAll(async () => {
  await app?.close();
  await testDb?.drop();
});

let fans = 0;
async function signUp(name = "Asha"): Promise<string> {
  const payload = { email: `fan${++fans}@example.com`, password: "long enough", name };
  return (await app.inject({ method: "POST", url: "/api/auth/signup", payload })).json().token;
}
const post = (text: unknown, token?: string, match = "demo") =>
  app.inject({
    method: "POST",
    url: `/api/matches/${match}/chat`,
    payload: { text },
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const messages = async () => (await app.inject("/api/matches/demo/chat")).json().messages;

test("a message is stored, sent to everyone and listed with the ball it followed", async () => {
  verdict = { blocked: false, by: "ai" };
  const token = await signUp();
  const early = await post("  Come on!  ", token);
  expect(early.statusCode).toBe(201);
  expect(early.json().message).toEqual({
    id: expect.any(String),
    user: { name: "Asha" },
    text: "Come on!",
    ball: null,
    ts: expect.stringMatching(/^\d{4}-.*Z$/),
  });
  const client = await testDb.db.connect();
  await bowl(client, "demo");
  client.release();
  const { message } = (await post("<b>First ball!</b>", token)).json();
  expect(message).toMatchObject({ ball: "0.1", text: "<b>First ball!</b>" });
  expect(await messages()).toEqual([early.json().message, message]);
  expect(sent).toEqual([
    { type: "chat", ...early.json().message },
    { type: "chat", ...message },
  ]);
});

test("blocked messages get 422, and are neither stored nor sent", async () => {
  const token = await signUp();
  const before = [await messages(), sent.length];
  verdict = { blocked: true, by: "ai" };
  for (const text of ["something only the AI understands", "chutiya"]) {
    const response = await post(text, token);
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe("MESSAGE_BLOCKED");
    expect(response.body).not.toContain(text);
  }
  expect([await messages(), sent.length]).toEqual(before);
});

test("the sixth message in ten seconds gets 429, and blocked ones count", async () => {
  const token = await signUp();
  verdict = { blocked: false, by: "ai" };
  const codes: number[] = [];
  for (const text of ["1", "chutiya", "3", "4", "5"])
    codes.push((await post(text, token)).statusCode);
  expect(codes).toEqual([201, 422, 201, 201, 201]);
  const sixth = await post("6", token);
  expect(sixth.statusCode).toBe(429);
  expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(0);
  expect((await post("another fan", await signUp())).statusCode).toBe(201);
});

test("refuses empty, long, wrong and anonymous messages, and unknown matches", async () => {
  const token = await signUp();
  const refused = ["", "   ", "\u200b\u200b", "\u0000", "x".repeat(301), 5, null];
  for (const text of refused) {
    expect((await post(text, token)).statusCode, JSON.stringify(text)).toBe(400);
  }
  expect((await post("hello")).statusCode).toBe(401);
  expect((await post("hello", token, "nope")).statusCode).toBe(404);
  expect((await app.inject("/api/matches/nope/chat")).statusCode).toBe(404);
  const cleaned = await post("a\u0000b\nc\u202ed", token);
  expect(cleaned.json().message.text).toBe("a b c d");
  expect((await post("x".repeat(300), token)).statusCode).toBe(201);
});

test("lists the latest 50, oldest first", async () => {
  await testDb.db.query(
    `INSERT INTO chat_messages (match_id, user_id, body, moderated_by)
     SELECT 'demo', (SELECT id FROM users LIMIT 1), 'message ' || n, 'ai'
     FROM generate_series(1, 60) n`,
  );
  const texts = (await messages()).map((message: { text: string }) => message.text);
  expect(texts).toEqual(Array.from({ length: 50 }, (_, i) => `message ${i + 11}`));
});

test("messages sent while the AI was away are checked later, and bad ones disappear", async () => {
  verdict = { blocked: false, by: "local" };
  const token = await signUp();
  const good = (await post("lovely shot", token)).json().message;
  const bad = (await post("something cruel", token)).json().message;
  sent.length = 0;
  const { db } = testDb;
  let away = true;
  const moderator: Moderator = {
    check: () => expect.unreachable(),
    recheck: async (texts) => (away ? null : texts.map((text) => text.includes("cruel"))),
  };
  expect(await recheckOnce({ db, moderator, publish })).toBe(0);
  expect((await messages()).at(-1)).toEqual(bad);
  away = false;
  expect(await recheckOnce({ db, moderator, publish })).toBe(2);
  expect((await messages()).at(-1)).toEqual(good);
  expect(sent).toEqual([{ type: "chat_removed", id: bad.id }]);
  expect(await recheckOnce({ db, moderator, publish })).toBe(0);
});
