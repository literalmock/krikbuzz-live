import { randomUUID } from "node:crypto";
import type { ChatMessage } from "@krikbuzz/shared";
import { expect, test } from "vitest";

const baseUrl = process.env.TARGET_URL ?? "http://127.0.0.1:4000";
const url = new URL("/api/matches/demo/chat", baseUrl);
const post = (text: string, token?: string) =>
  fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ text }),
  });

test("chat reaches everyone watching, blocks abuse and slows down the sixth message", async () => {
  const signup = await fetch(new URL("/api/auth/signup", baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `contract-${randomUUID()}@example.com`,
      password: "contract-test-password",
      name: "Test",
    }),
  });
  const { token } = await signup.json();
  const socket = new WebSocket(new URL("/ws?matchId=demo", baseUrl.replace(/^http/, "ws")));
  const received: { type: string; id?: string }[] = [];
  socket.onmessage = ({ data }) => received.push(JSON.parse(data));
  await expect
    .poll(() => received.some(({ type }) => type === "ready"), { timeout: 5000 })
    .toBe(true);

  expect((await post("What a catch!")).status).toBe(401);
  // Always the same text, so that the AI is asked about it only once.
  const response = await post("What a catch!", token);
  expect(response.status).toBe(201);
  const { message } = (await response.json()) as { message: ChatMessage };
  expect(message).toMatchObject({ user: { name: "Test" }, text: "What a catch!" });
  await expect.poll(() => received).toContainEqual({ type: "chat", ...message });
  socket.close();
  const { messages } = await (await fetch(url)).json();
  expect(messages).toContainEqual(message);

  expect((await post("you stupid idiot", token)).status).toBe(422);
  for (let i = 0; i < 3; i++) expect((await post("What a catch!", token)).status).toBe(201);
  const sixth = await post("What a catch!", token);
  expect(sixth.status).toBe(429);
  expect(Number(sixth.headers.get("retry-after"))).toBeGreaterThan(0);
});
